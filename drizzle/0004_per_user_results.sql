ALTER TABLE `results` ADD `user_id` text;--> statement-breakpoint
CREATE INDEX `results_user_created_idx` ON `results` (`user_id`,`created`);