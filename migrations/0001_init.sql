CREATE TABLE words (
  id         INTEGER PRIMARY KEY,
  text       TEXT NOT NULL,
  text_norm  TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE meanings (
  id             INTEGER PRIMARY KEY,
  word_id        INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  position       INTEGER NOT NULL,
  part_of_speech TEXT,                       -- noun | verb | adjective | adverb | phrase | other | NULL
  description    TEXT NOT NULL,              -- may contain [hints]
  examples       TEXT NOT NULL DEFAULT '',   -- one per line
  also_accept    TEXT NOT NULL DEFAULT '',   -- comma-separated
  created_at     TEXT NOT NULL,

  -- progress (owned by the API)
  stage                 TEXT NOT NULL DEFAULT 'new',  -- new | learning | review | known
  level                 INTEGER,             -- 1 | 2 while learning
  level_correct         INTEGER NOT NULL DEFAULT 0,
  review_step           INTEGER,             -- 0..4 index into [1,3,7,14,30] while in review
  due_date              TEXT,                -- YYYY-MM-DD for review/known
  last_counted_date     TEXT,                -- YYYY-MM-DD
  learn_next_at         TEXT,                -- set by "Learn next"; newest first in the queue
  entered_learning_date TEXT,                -- YYYY-MM-DD it last entered Learning
  last_asked_date       TEXT,                -- YYYY-MM-DD it was last in a daily plan; drives rotation
  first_studied_date    TEXT,
  graduated_date        TEXT,
  correct_count         INTEGER NOT NULL DEFAULT 0,
  wrong_count           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE answers (
  id         TEXT PRIMARY KEY,               -- client-generated UUID (idempotency)
  meaning_id INTEGER NOT NULL REFERENCES meanings(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  mode       TEXT NOT NULL,                  -- choose | write
  raw_answer TEXT NOT NULL,
  result     TEXT NOT NULL,                  -- correct | almost | wrong
  used_hint  INTEGER NOT NULL,               -- 0/1
  counted    INTEGER NOT NULL,               -- 0/1, whether it changed progression
  created_at TEXT NOT NULL
);

CREATE TABLE daily_plans (
  local_date  TEXT NOT NULL,
  position    INTEGER NOT NULL,
  meaning_id  INTEGER NOT NULL REFERENCES meanings(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,                 -- review | learning | intro
  mode        TEXT NOT NULL,                 -- choose | write
  answered_at TEXT,
  PRIMARY KEY (local_date, position)
);

CREATE TABLE daily_completions (
  local_date   TEXT PRIMARY KEY,             -- a day whose plan was fully answered; drives the streak
  completed_at TEXT NOT NULL
);

CREATE TABLE settings (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  daily_learning INTEGER NOT NULL DEFAULT 10,  -- max Learning cards per daily session
  queue_size     INTEGER NOT NULL DEFAULT 15   -- max meanings in Learning at once
);

CREATE INDEX idx_meanings_stage_due ON meanings(stage, due_date);
CREATE INDEX idx_meanings_word_id ON meanings(word_id);
CREATE INDEX idx_answers_meaning_id ON answers(meaning_id);
CREATE INDEX idx_answers_local_date ON answers(local_date);

INSERT INTO settings (id, daily_learning, queue_size) VALUES (1, 10, 15);
