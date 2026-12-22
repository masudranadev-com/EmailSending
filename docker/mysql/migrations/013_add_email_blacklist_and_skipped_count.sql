ALTER TABLE campaign
  ADD COLUMN skipped_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER failed_count;

CREATE TABLE IF NOT EXISTS blacklisted_emails (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(320) NOT NULL,
  reason VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY blacklisted_emails_email_unique (email),
  KEY blacklisted_emails_created_id_index (created_at, id)
) ENGINE=InnoDB;
