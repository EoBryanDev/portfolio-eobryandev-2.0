-- Ephemeral/CI Postgres bootstrap (EOB-265). Reproduces provision-portfolio.yaml +
-- provision-portfolio-ro.yaml (oci-infra): both roles, limits, role settings (SR-DB-3).
-- Passwords are ephemeral-only test values, not secrets. Grants stay in migration 0001.
-- Runs once, as the container superuser, by /docker-entrypoint-initdb.d.

CREATE ROLE eobryandev_portifolio_app LOGIN PASSWORD 'ephemeral-app-pw' CONNECTION LIMIT 20;
CREATE ROLE eobryandev_portifolio_ro LOGIN NOINHERIT PASSWORD 'ephemeral-ro-pw' CONNECTION LIMIT 10;

CREATE DATABASE "eobryandev-portifolio" OWNER eobryandev_portifolio_app;

ALTER ROLE eobryandev_portifolio_app SET statement_timeout = '30s';

ALTER ROLE eobryandev_portifolio_ro IN DATABASE "eobryandev-portifolio" SET default_transaction_read_only = on;
ALTER ROLE eobryandev_portifolio_ro IN DATABASE "eobryandev-portifolio" SET statement_timeout = '5s';
ALTER ROLE eobryandev_portifolio_ro IN DATABASE "eobryandev-portifolio" SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE eobryandev_portifolio_ro IN DATABASE "eobryandev-portifolio" SET lock_timeout = '2s';
