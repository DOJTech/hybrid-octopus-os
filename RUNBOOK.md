# Runbook
**Deploy:** push to GitHub; Render redeploys. CI runs the tests. Health: /healthz (alive), /readyz (database works).
**Backups:** set OCTO_BACKUP_HOURS (for example 24). Files go in the data folder, under backups/. Also use the Cases tab, Download backup, and keep copies elsewhere.
**Restore:** stop the app, replace the database file at DB_PATH with a backup file, start it. Check the Proof tab (ledger verified).
**Rotate the data key:** stop the app, run `OCTO_OLD_KEY=old OCTO_NEW_KEY=new DB_PATH=... node rotate-key.js`, set OCTO_DATA_KEY to the new key, start.
**Lost owner key:** with two-step login off, stop the app, and ask a developer to reset the members table. Prevention: save the key and keep a second owner.
**Alert token leaked:** change OCTO_ALERT_TOKEN, redeploy, update monitoring tools.
**Suspected breach:** revoke members (Team tab), rotate OCTO_DATA_KEY and OCTO_ALERT_TOKEN, review the ledger, tell affected users.
**Upgrade Node:** keep Node 22.13 or newer.
