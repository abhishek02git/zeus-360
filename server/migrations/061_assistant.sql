-- Ask Zeus assistant (docs/ASK-ZEUS-ASSISTANT-DESIGN.md §7): conversations, question/answer turns, feedback, reviews, approved answers.
CREATE TABLE assistant_conversations (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL,
  context_entity TEXT, context_ref TEXT, context_label TEXT, context_to TEXT,
  enquiry_id INTEGER REFERENCES enquiries(id), deleted_at TEXT, created_at TEXT NOT NULL, last_activity_at TEXT NOT NULL);
CREATE INDEX ix_asst_conv_user ON assistant_conversations (user_id, last_activity_at);

CREATE TABLE assistant_messages (id INTEGER PRIMARY KEY, conversation_id INTEGER NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('question','answer')), text TEXT,
  outcome TEXT CHECK (outcome IN ('answered','no_answer','restricted','sensitive','out_of_scope','clarify','error','stopped')),
  answer_json TEXT, engine TEXT, lookups_json TEXT, matched_pattern TEXT, duration_ms INTEGER,
  asked_as_json TEXT, flagged INTEGER NOT NULL DEFAULT 0, review_status TEXT, created_at TEXT NOT NULL);
CREATE INDEX ix_asst_msg_conv ON assistant_messages (conversation_id, id);
CREATE INDEX ix_asst_msg_created ON assistant_messages (role, created_at);

CREATE TABLE assistant_feedback (message_id INTEGER PRIMARY KEY REFERENCES assistant_messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id), rating TEXT NOT NULL CHECK (rating IN ('up','down')), reason TEXT, comment TEXT, created_at TEXT NOT NULL);

CREATE TABLE assistant_reviews (message_id INTEGER PRIMARY KEY REFERENCES assistant_messages(id) ON DELETE CASCADE,
  verdict TEXT NOT NULL CHECK (verdict IN ('correct','partly_correct','incorrect')), cause TEXT, corrected_text TEXT, sources_json TEXT,
  tell_user INTEGER NOT NULL DEFAULT 0, reuse INTEGER NOT NULL DEFAULT 0, note TEXT, reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT NOT NULL);

CREATE TABLE assistant_approved_answers (id INTEGER PRIMARY KEY, question_norm TEXT NOT NULL, access_key TEXT NOT NULL,
  text TEXT NOT NULL, sources_json TEXT, source_message_id INTEGER REFERENCES assistant_messages(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  UNIQUE (question_norm, access_key));

CREATE TABLE assistant_user_state (user_id INTEGER PRIMARY KEY REFERENCES users(id), privacy_seen_at TEXT);

ALTER TABLE enquiries ADD COLUMN assistant_conversation_id INTEGER REFERENCES assistant_conversations(id);
