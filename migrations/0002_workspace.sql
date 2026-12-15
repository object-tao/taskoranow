CREATE TABLE IF NOT EXISTS workspace (
  owner TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS workspace_backup (
  owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  data TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY(owner,revision)
);
CREATE TRIGGER IF NOT EXISTS preserve_workspace BEFORE UPDATE ON workspace BEGIN
  INSERT OR IGNORE INTO workspace_backup(owner,revision,data,saved_at) VALUES(OLD.owner,OLD.revision,OLD.data,OLD.updated_at);
  DELETE FROM workspace_backup WHERE owner=OLD.owner AND revision NOT IN (SELECT revision FROM workspace_backup WHERE owner=OLD.owner ORDER BY revision DESC LIMIT 20);
END;
CREATE TABLE IF NOT EXISTS attachment (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
 task_id TEXT NOT NULL,
 name TEXT NOT NULL,
 mime TEXT NOT NULL,
 size INTEGER NOT NULL,
 body BLOB NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS attachment_owner_task ON attachment(owner,task_id);
