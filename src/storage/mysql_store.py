"""MySQL persistence for uwork4. Reads one request from stdin, never logs data."""
import json
import os
from pathlib import Path
import re
import sqlite3
import ssl
import sys

import pymysql


def ident(name):
    if not re.fullmatch(r'[a-z_][a-z0-9_]*', name):
        raise ValueError('bad column')
    return f"`{name}`"


def connect():
    settings = json.loads((Path(os.environ['CREDENTIALS_DIRECTORY']) / 'mysql.json').read_text())
    context = ssl.create_default_context(cafile=settings['ca'])
    port = settings.get('port', 3306)
    if type(port) is not int or not 1 <= port <= 65535:
        raise ValueError('invalid port')
    db = pymysql.connect(host=settings['host'], port=port, user=settings['user'], password=settings['password'],
                         database=settings['database'], ssl=context, charset='utf8mb4',
                         connect_timeout=3, read_timeout=8, write_timeout=8)
    with db.cursor() as cur:
        cur.execute("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
        row = cur.fetchone()
        if not row or not row[1]:
            db.close()
            raise ValueError('TLS required')
    return db


def columns(cursor, table):
    cursor.execute('SHOW COLUMNS FROM ' + ident(table))
    return [r[0] for r in cursor]


def snapshot(cursor):
    cursor.execute("SELECT revision FROM uw_meta WHERE singleton=1")
    revision, = cursor.fetchone()
    cursor.execute("SHOW TABLES")
    tables = {}
    for table, in cursor.fetchall():
        if table == 'uw_meta':
            continue
        cursor.execute('SELECT * FROM ' + ident(table) + ' ORDER BY _seq')
        tables[table] = dict(columns=[x[0] for x in cursor.description], rows=list(cursor.fetchall()))
    return dict(revision=revision, tables=tables)


def put(cursor, table, names, rows):
    fields = ','.join(map(ident, names))
    params = ','.join('%s' for _ in names)
    cursor.executemany(f'INSERT INTO {ident(table)} ({fields}) VALUES ({params})', rows)


def migrate(cursor, folder):
    cursor.execute('SHOW TABLES')
    if cursor.fetchall():
        raise ValueError('target must be empty')
    tables = {}
    for prefix, filename in [('project_', 'projects.sqlite')]:
        local = sqlite3.connect((Path(folder).resolve()/filename).as_uri()+'?mode=ro', uri=True)
        local.execute('BEGIN')
        if local.execute("PRAGMA integrity_check").fetchall()!=[('ok',)] or local.execute('PRAGMA foreign_key_check').fetchall():
            raise ValueError('source is not consistent')
        for name, in local.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
            target = prefix + name
            info = local.execute('PRAGMA table_info('+ident(name)+')').fetchall()
            fields = ['_seq']+[i[1] for i in info]
            ddl = ['_seq BIGINT PRIMARY KEY']
            for _, col, kind, required, _, pk in info:
                integer = kind == 'INTEGER' or (name=='sqlite_sequence' and col=='seq')
                sqltype = 'BIGINT' if integer else ('VARCHAR(191)' if pk and col!='change' else 'LONGTEXT')
                ddl.append(ident(col)+' '+sqltype+(' NOT NULL' if required else ''))
            keys = [ident(i[1]) for i in info if i[5]]
            if keys and name!='decisions':
                ddl.append('UNIQUE ('+','.join(keys)+')')
            cursor.execute(f"CREATE TABLE {ident(target)} ({','.join(ddl)}) ENGINE=InnoDB")
            query = 'SELECT rowid,'+','.join(map(ident,fields[1:]))+' FROM '+ident(name)+' ORDER BY rowid'
            tables[target] = dict(columns=fields, rows=local.execute(query).fetchall())
        local.close()
    cursor.execute('CREATE TABLE uw_meta(singleton INT PRIMARY KEY,revision BIGINT NOT NULL) ENGINE=InnoDB')
    cursor.execute("INSERT INTO uw_meta VALUES(1,1)")
    for table, spec in tables.items():
        put(cursor, table, spec['columns'], spec['rows'])
    if snapshot(cursor)['tables'] != tables:
        raise ValueError('source and destination differ')
    return {t:len(spec['rows']) for t,spec in tables.items()}


def commit(cursor, request):
    cursor.execute("UPDATE uw_meta SET revision=revision+1 WHERE singleton=1 AND revision=%s", request['revision'])
    if cursor.rowcount != 1:
        raise ValueError('stale writer')
    for table, delta in request['changes'].items():
        if not table.startswith(('inbox_', 'project_')) or columns(cursor,table)!=delta['columns']:
            raise ValueError('schema mismatch')
        for seq in delta['removed']:
            cursor.execute('DELETE FROM '+ident(table)+' WHERE _seq=%s',seq)
        put(cursor,table,delta['columns'],delta['added'])
    return request['revision'] + 1


def main():
    request = json.load(sys.stdin)
    with connect() as db, db.cursor() as cur:
        if request['mode']=='initialize':
            # Only a completely empty database can be initialized. A partial
            # migration or a site database must never be treated as a fresh one.
            cur.execute('SHOW TABLES')
            existing = {row[0] for row in cur.fetchall()}
            if not existing:
                migrate(cur, request['folder'])
            elif not {'uw_meta', 'project_local_dispatches', 'project_agent_versions'} <= existing:
                raise ValueError('incompatible database')
            result = dict(ready=True)
        elif request['mode']=='revision':
            cur.execute("SELECT revision FROM uw_meta WHERE singleton=1")
            result, = cur.fetchone()
        elif request['mode']=='check':
            cur.execute("SELECT revision FROM uw_meta WHERE singleton=1")
            if not cur.fetchone():
                raise ValueError('missing metadata')
            result = dict(ready=True)
        elif request['mode']=='migrate':
            result = migrate(cur, request['folder'])
        elif request['mode']=='load':
            result = snapshot(cur)
        elif request['mode']=='audit':
            cur.execute("SELECT id,data FROM project_events")
            result = [dict(id=key,run=event['run'],attempt=(event.get('job') or {}).get('attempt'))
                      for key,body in cur for event in [json.loads(body)]
                      if str(event.get('run','')).startswith('run-')]
        elif request['mode']=='commit':
            result = commit(cur,request)
        else:
            raise ValueError('invalid mode')
        db.commit()
        json.dump(result,sys.stdout,ensure_ascii=False)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(type(exc).__name__,exc.args[0] if exc.args and isinstance(exc.args[0],int) else 'store failed',file=sys.stderr)
        sys.exit(1)
