from pathlib import Path
read=lambda p:Path(p).read_text()
Path('docs/manage.html').write_text(read('manage.html').replace('/*shared*/',read('shared.js')).replace('/*app*/',read('app.js')))
import json
schema=read('migrations/0001.sql').replace('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS ').replace('INSERT INTO staff(name) VALUES (\'Pathologist 1\'),(\'Dr. Schultz\')', 'INSERT INTO staff(id,name) VALUES (1,\'Pathologist 1\'),(2,\'Dr. Schultz\')').replace('INSERT INTO ', 'INSERT OR IGNORE INTO ')
queries=schema.splitlines()+['CREATE TABLE IF NOT EXISTS marrow_preview_v1(id INTEGER PRIMARY KEY)']
Path('docs/_worker.js').write_text('const previewSchema='+json.dumps(queries)+';\n'+read('shared.js')+read('worker.js'))
