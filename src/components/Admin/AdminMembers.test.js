import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminMembers from "./AdminMembers";
import { db } from "../../lib/supabase";
import { sendEmailForMemberShipPaymentConfirmation as notify } from "../../lib/emailService";

jest.mock("../../lib/supabase", () => ({
  db: { getMembersLite: jest.fn(), checkTransactionIdUniqueness: jest.fn(), updateMember: jest.fn() },
}));
jest.mock("../../lib/emailService", () => ({ sendEmailForMemberShipPaymentConfirmation: jest.fn() }));

const member = { id: "m1", first_name: "Test", last_name: "Member", email: "test@example.org",
  payment_status: "pending", status: "pending", membership_type: "yearly" };

beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  db.getMembersLite.mockResolvedValue({data:[member]});
  db.checkTransactionIdUniqueness.mockResolvedValue({isUnique:true});
  render(<AdminMembers />);
  fireEvent.click(await screen.findByTitle("Mark as Paid"));
  fireEvent.change(screen.getByLabelText("Payment method"), {target:{value:"zelle"}});
  fireEvent.change(screen.getByLabelText("Transaction ID"), {target:{value:" ABC123 "}});
});

const submit = () => fireEvent.click(screen.getByRole("button", {name:"Mark as paid"}));

test("cancelling leaves the member unchanged", () => {
  fireEvent.click(screen.getByRole("button", {name:"Cancel"}));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(db.updateMember).not.toHaveBeenCalled();
});

test("rejects duplicate transaction IDs", async () => {
  db.checkTransactionIdUniqueness.mockResolvedValue({isUnique:false});
  submit();
  await screen.findByText(/already in use/);
  expect(db.checkTransactionIdUniqueness).toHaveBeenCalledWith("ABC123","m1");
  expect(db.updateMember).not.toHaveBeenCalled();
});

test("failed save keeps the dialog open without emailing", async () => {
  db.updateMember.mockResolvedValue({error:{message:"failed"}});
  submit();
  await screen.findByText(/Could not save/);
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(notify).not.toHaveBeenCalled();
});

test("saves and emails the recorded payment", async () => {
  db.updateMember.mockImplementation(async (id, updates) => ({data:[{...member,...updates}]}));
  submit();
  await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({
    transaction_id:"ABC123",payment_method:"zelle",
  })));
  expect(db.updateMember).toHaveBeenCalledWith("m1", expect.objectContaining({
    payment_status:"paid",status:"active",payment_method:"zelle",transaction_id:"ABC123",
  }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
