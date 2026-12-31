CREATE TABLE items (
  pk TEXT NOT NULL,
  sk TEXT NOT NULL,
  list TEXT,
  sort TEXT,
  expires_at INTEGER,
  body TEXT NOT NULL,
  PRIMARY KEY (pk, sk)
) WITHOUT ROWID;

CREATE INDEX items_by_list ON items (list, sort) WHERE list IS NOT NULL;
CREATE INDEX items_by_expiry ON items (expires_at) WHERE expires_at IS NOT NULL;
