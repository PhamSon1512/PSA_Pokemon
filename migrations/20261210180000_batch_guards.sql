-- Optimistic-concurrency guard for D1 batches.
-- A batch starts with:  INSERT INTO batch_guards(code) SELECT '<CODE>' WHERE NOT EXISTS (<expected state>)
-- If the row is still in the state the service read, nothing is inserted and the batch continues.
-- If another request changed it in between, the trigger aborts the whole batch with <CODE>,
-- so no money moves and no status is overwritten. The table never holds rows.
CREATE TABLE IF NOT EXISTS batch_guards (
  code TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS batch_guards_abort
BEFORE INSERT ON batch_guards
BEGIN
  SELECT RAISE(ABORT, NEW.code);
END;

-- A cancelled delivery request has already returned its cards and refunded its fee: it can never change status again.
CREATE TRIGGER IF NOT EXISTS delivery_requests_cancelled_final
BEFORE UPDATE OF status ON delivery_requests
WHEN OLD.status = 'CANCELLED' AND NEW.status <> 'CANCELLED'
BEGIN
  SELECT RAISE(ABORT, 'DELIVERY_ALREADY_CANCELLED');
END;

-- A cancelled or returned order can never be marked paid.
CREATE TRIGGER IF NOT EXISTS orders_no_pay_when_cancelled
BEFORE UPDATE OF payment_status ON orders
WHEN NEW.payment_status = 'PAID' AND OLD.payment_status <> 'PAID' AND OLD.status IN ('CANCELLED', 'RETURNED')
BEGIN
  SELECT RAISE(ABORT, 'ORDER_NOT_PAYABLE');
END;
