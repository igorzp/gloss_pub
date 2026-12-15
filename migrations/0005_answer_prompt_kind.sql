ALTER TABLE answers ADD COLUMN prompt_kind TEXT;
CREATE INDEX idx_answers_meaning_date ON answers(meaning_id, local_date);
