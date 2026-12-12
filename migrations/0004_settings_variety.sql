-- Daily-session variety switches (both on by default): shuffle the plan order, vary the card prompt.
ALTER TABLE settings ADD COLUMN shuffle_session INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN vary_prompt INTEGER NOT NULL DEFAULT 1;
