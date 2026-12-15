-- Change only the existing Square reconciliation schedule, not its command or credentials.
select cron.alter_job(
  job_id := (select jobid from cron.job where jobname='msa-square-credit-sync'),
  schedule := '0 11 * * *'
);

