-- A TOPUP ledger row may only be written for a top-up that is APPROVED at that moment.
-- approveTopup's batch sets status first (guarded by WHERE status IN open); if a concurrent cancel/reject
-- won the race, that UPDATE changes 0 rows and this trigger aborts the whole batch, so no money is credited.
CREATE TRIGGER IF NOT EXISTS wallet_tx_topup_requires_approved
BEFORE INSERT ON wallet_transactions
WHEN NEW.type = 'TOPUP' AND NOT EXISTS (
  SELECT 1 FROM wallet_topups t WHERE t.id = NEW.ref_id AND t.status = 'APPROVED'
)
BEGIN
  SELECT RAISE(ABORT, 'TOPUP_NOT_APPROVED');
END;
