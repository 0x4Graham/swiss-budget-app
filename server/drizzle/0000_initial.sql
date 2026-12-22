CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`currency` text NOT NULL,
	`current_balance` real,
	`last_updated` text,
	`is_joint` integer DEFAULT false,
	`personal_share` real DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE `ai_insights_cache` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`month` integer NOT NULL,
	`insights` text NOT NULL,
	`generated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `amortization_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`mortgage_id` integer,
	`date` text NOT NULL,
	`amount` real NOT NULL,
	`type` text NOT NULL,
	`notes` text,
	FOREIGN KEY (`mortgage_id`) REFERENCES `mortgage`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `budget_targets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category` text NOT NULL,
	`monthly_limit` real NOT NULL,
	`currency` text DEFAULT 'CHF',
	`is_active` integer DEFAULT true
);
--> statement-breakpoint
CREATE TABLE `category_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pattern` text NOT NULL,
	`category` text NOT NULL,
	`priority` integer DEFAULT 0,
	`source` text DEFAULT 'manual'
);
--> statement-breakpoint
CREATE TABLE `crypto_positions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`wallet_id` integer NOT NULL,
	`name` text NOT NULL,
	`symbol` text NOT NULL,
	`quantity` real NOT NULL,
	`value_chf` real,
	`price_chf` real,
	`position_type` text NOT NULL,
	`chain_id` text,
	`protocol` text,
	`synced_at` text NOT NULL,
	FOREIGN KEY (`wallet_id`) REFERENCES `crypto_wallets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_crypto_positions_wallet` ON `crypto_positions` (`wallet_id`);--> statement-breakpoint
CREATE TABLE `crypto_wallets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`address` text NOT NULL,
	`label` text,
	`chains` text,
	`last_synced` text,
	`total_value_chf` real
);
--> statement-breakpoint
CREATE TABLE `exchange_rates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`base_currency` text NOT NULL,
	`target_currency` text NOT NULL,
	`rate` real NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_exchange_rates_unique` ON `exchange_rates` (`date`,`base_currency`,`target_currency`);--> statement-breakpoint
CREATE TABLE `holdings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`security_name` text NOT NULL,
	`isin` text,
	`asset_class` text,
	`currency` text NOT NULL,
	`quantity` real,
	`average_price` real,
	`market_price` real,
	`price_date` text,
	`valuation_original` real,
	`exchange_rate` real,
	`valuation_chf` real,
	`portfolio_percentage` real,
	`snapshot_date` text NOT NULL,
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP'
);
--> statement-breakpoint
CREATE TABLE `import_batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batch_id` text NOT NULL,
	`source` text NOT NULL,
	`file_name` text NOT NULL,
	`file_hash` text NOT NULL,
	`transaction_count` integer DEFAULT 0,
	`duplicate_count` integer DEFAULT 0,
	`status` text DEFAULT 'completed',
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP'
);
--> statement-breakpoint
CREATE UNIQUE INDEX `import_batches_batch_id_unique` ON `import_batches` (`batch_id`);--> statement-breakpoint
CREATE TABLE `isin_ticker_map` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`isin` text NOT NULL,
	`ticker` text NOT NULL,
	`exchange` text,
	`security_name` text,
	`resolved_by` text DEFAULT 'auto',
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP'
);
--> statement-breakpoint
CREATE UNIQUE INDEX `isin_ticker_map_isin_unique` ON `isin_ticker_map` (`isin`);--> statement-breakpoint
CREATE TABLE `monthly_summaries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`month` integer NOT NULL,
	`total_income` real,
	`total_spending` real,
	`total_saved` real,
	`savings_rate` real,
	`total_invested` real,
	`investment_performance` real,
	`currency` text DEFAULT 'CHF'
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_monthly_summaries_unique` ON `monthly_summaries` (`year`,`month`,`currency`);--> statement-breakpoint
CREATE TABLE `mortgage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`property_name` text,
	`property_value` real,
	`purchase_price` real,
	`tranche` integer,
	`principal` real NOT NULL,
	`interest_rate` real NOT NULL,
	`rate_type` text,
	`fixed_rate_end_date` text,
	`start_date` text NOT NULL,
	`monthly_interest` real,
	`ownership_share` real DEFAULT 1,
	`account_number` text
);
--> statement-breakpoint
CREATE TABLE `net_worth_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`bank_accounts_chf` real,
	`investments_chf` real,
	`crypto_chf` real,
	`pillar_3a_chf` real,
	`property_value` real,
	`mortgage_outstanding` real,
	`credit_card_balance` real,
	`total_assets` real,
	`total_liabilities` real,
	`net_worth` real
);
--> statement-breakpoint
CREATE TABLE `pillar_3a` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`provider` text NOT NULL,
	`account_number` text,
	`strategy` text,
	`current_balance` real,
	`linked_to_mortgage` integer DEFAULT false,
	`linked_mortgage_id` integer,
	`last_updated` text,
	`annual_contribution` real DEFAULT 0,
	`ytd_contribution` real DEFAULT 0,
	`is_excluded` integer DEFAULT false,
	FOREIGN KEY (`linked_mortgage_id`) REFERENCES `mortgage`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pillar_3a_contributions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`date` text NOT NULL,
	`amount` real NOT NULL,
	`mortgage_tranche_id` integer,
	`notes` text,
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (`account_id`) REFERENCES `pillar_3a`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mortgage_tranche_id`) REFERENCES `mortgage`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `portfolio_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`snapshot_date` text NOT NULL,
	`total_value_chf` real,
	`absolute_performance` real,
	`performance_mwr` real,
	`net_new_monies` real,
	`variation_assets` real,
	`kind` text DEFAULT 'live'
);
--> statement-breakpoint
CREATE TABLE `price_cache` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticker` text NOT NULL,
	`current_price` real,
	`previous_close` real,
	`day_high` real,
	`day_low` real,
	`day_open` real,
	`change_percent` real,
	`currency` text,
	`fetched_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `price_cache_ticker_unique` ON `price_cache` (`ticker`);--> statement-breakpoint
CREATE TABLE `price_candles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticker` text NOT NULL,
	`date` text NOT NULL,
	`open` real,
	`high` real,
	`low` real,
	`close` real,
	`volume` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_price_candles_unique` ON `price_candles` (`ticker`,`date`);--> statement-breakpoint
CREATE TABLE `report_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`month` integer NOT NULL,
	`title` text NOT NULL,
	`summary_json` text NOT NULL,
	`report_json` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP'
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_report_snapshots_unique` ON `report_snapshots` (`year`,`month`);--> statement-breakpoint
CREATE TABLE `saxo_instruments` (
	`uic` integer PRIMARY KEY NOT NULL,
	`asset_type` text NOT NULL,
	`symbol` text,
	`description` text,
	`isin` text,
	`currency` text,
	`exchange_id` text,
	`resolved_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_saxo_instruments_isin` ON `saxo_instruments` (`isin`);--> statement-breakpoint
CREATE TABLE `saxo_tokens` (
	`id` integer PRIMARY KEY NOT NULL,
	`access_token` text,
	`access_token_expires_at` text,
	`refresh_token` text,
	`refresh_token_expires_at` text,
	`environment` text DEFAULT 'live' NOT NULL,
	`last_refreshed_at` text,
	`last_error` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `statement_balances` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`year` integer NOT NULL,
	`month` integer NOT NULL,
	`opening_balance` real NOT NULL,
	`closing_balance` real NOT NULL,
	`currency` text NOT NULL,
	`notes` text,
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP',
	`updated_at` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_statement_balances_unique` ON `statement_balances` (`account_id`,`year`,`month`);--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`merchant_name` text NOT NULL,
	`merchant_pattern` text NOT NULL,
	`category` text,
	`frequency` text NOT NULL,
	`current_amount` real NOT NULL,
	`currency` text DEFAULT 'CHF',
	`first_seen_date` text,
	`last_seen_date` text,
	`next_expected_date` text,
	`status` text DEFAULT 'active',
	`is_confirmed` integer DEFAULT false,
	`billing_cycle` text DEFAULT 'monthly',
	`previous_amount` real,
	`price_change_date` text,
	`confidence` real,
	`matched_transaction_count` integer,
	`subcategory` text,
	`notes` text
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer,
	`source` text NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`merchant` text,
	`amount` real NOT NULL,
	`currency` text NOT NULL,
	`amount_chf` real,
	`foreign_currency` text,
	`foreign_amount` real,
	`category` text,
	`category_confidence` real,
	`category_source` text,
	`transaction_type` text,
	`raw_type` text,
	`card_number` text,
	`location` text,
	`is_duplicate` integer DEFAULT false,
	`is_work_related` integer DEFAULT false,
	`import_batch_id` text,
	`mortgage_account` text,
	`spread_start` text,
	`spread_months` integer,
	`personal_share` real,
	`created_at` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_transactions_date` ON `transactions` (`date`);--> statement-breakpoint
CREATE INDEX `idx_transactions_category` ON `transactions` (`category`);--> statement-breakpoint
CREATE INDEX `idx_transactions_source` ON `transactions` (`source`);--> statement-breakpoint
CREATE INDEX `idx_transactions_account_id` ON `transactions` (`account_id`);--> statement-breakpoint
CREATE INDEX `idx_transactions_merchant` ON `transactions` (`merchant`);--> statement-breakpoint
CREATE INDEX `idx_transactions_type` ON `transactions` (`transaction_type`);--> statement-breakpoint
CREATE INDEX `idx_transactions_currency` ON `transactions` (`currency`);--> statement-breakpoint
CREATE INDEX `idx_transactions_import_batch` ON `transactions` (`import_batch_id`);--> statement-breakpoint
CREATE INDEX `idx_transactions_date_category` ON `transactions` (`date`,`category`);--> statement-breakpoint
CREATE INDEX `idx_transactions_date_source` ON `transactions` (`date`,`source`);--> statement-breakpoint
CREATE INDEX `idx_transactions_dedup` ON `transactions` (`date`,`amount`,`description`);--> statement-breakpoint
CREATE INDEX `idx_transactions_mortgage_account` ON `transactions` (`mortgage_account`);