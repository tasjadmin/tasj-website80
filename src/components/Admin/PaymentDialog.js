import React, { useEffect, useRef, useState } from "react";
import { db } from "../../lib/supabase";

export default function PaymentDialog({ member, onClose, onSave }) {
  const dialog = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const transactionId = form.get("transaction_id").trim();
    if (!transactionId) return setError("Enter a transaction ID.");
    setSaving(true);
    setError("");
    try {
      const check = await db.checkTransactionIdUniqueness(transactionId, member.id);
      if (check.error) return setError("Could not check the transaction ID. Please try again.");
      if (!check.isUnique) return setError("This transaction ID is already in use.");
      const message = await onSave({
        payment_status: "paid",
        payment_method: form.get("payment_method"),
        transaction_id: transactionId,
      });
      if (message) return setError(message);
      onClose();
    } catch {
      setError("Could not confirm payment. Refresh the member list before retrying.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="member-payment-dialog" aria-labelledby="payment-heading"
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
      <form onSubmit={submit}>
        <h2 id="payment-heading">Mark as paid</h2>
        <p>{member.first_name} {member.last_name}<br />{member.email}</p>
        <label htmlFor="payment-method">Payment method</label>
        <select id="payment-method" name="payment_method" required disabled={saving}
          defaultValue={(member.payment_method || "").toLowerCase()}>
          <option value="">Select payment method</option>
          <option value="zelle">Zelle</option>
          <option value="venmo">Venmo</option>
          <option value="cash">Cash</option>
          <option value="check">Check</option>
          <option value="stripe">Stripe</option>
          <option value="other">Other</option>
        </select>
        <label htmlFor="payment-reference">Transaction ID</label>
        <input id="payment-reference" name="transaction_id" required disabled={saving}
          defaultValue={member.transaction_id || ""} autoComplete="off" />
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={saving}>{saving ? "Saving…" : "Mark as paid"}</button>
        </footer>
      </form>
    </dialog>
  );
}
