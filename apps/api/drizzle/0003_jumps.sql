-- Long jump and triple jump (docs/JUMPS.md). Every analysis stored so far is a run.
ALTER TABLE `analyses` ADD `event` text DEFAULT 'running' NOT NULL CHECK (`event` IN ('running', 'long_jump', 'triple_jump'));
