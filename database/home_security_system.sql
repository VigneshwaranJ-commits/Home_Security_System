-- ============================================================================
-- HOME SECURITY SYSTEM — MYSQL DATABASE SCHEMA
-- Database: home_security_system
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `home_security_system`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `home_security_system`;

CREATE TABLE IF NOT EXISTS `intrusion_events` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `event_type` VARCHAR(64) NOT NULL,
  `event_timestamp` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sensor_status` VARCHAR(32) NOT NULL,
  `buzzer_status` VARCHAR(16) NOT NULL,
  `led_status` VARCHAR(64) NOT NULL,
  `operating_mode` VARCHAR(24) NOT NULL DEFAULT 'ARMED',
  `source` VARCHAR(24) NOT NULL DEFAULT 'HARDWARE',
  `description` VARCHAR(255) NOT NULL DEFAULT '',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_event_timestamp` (`event_timestamp`),
  INDEX `idx_event_type` (`event_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
