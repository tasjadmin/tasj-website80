import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MembershipRegistration from "./MembershipRegistration";
import { db } from "../../lib/supabase";

jest.mock("../../contexts/SettingsContext", () => ({ useSettings: () => ({ settings: {} }) }));
jest.mock("../../lib/emailService", () => ({ sendEmailForMemberRegistration: jest.fn() }));
jest.mock("../../lib/supabase", () => ({ db: { getMemberByEmail: jest.fn(), createMember: jest.fn() } }));
jest.mock("react-intersection-observer", () => ({ useInView: () => [null, true] }));
jest.mock("react-router-dom", () => ({ useLocation: () => ({ search: "" }), useNavigate: () => jest.fn() }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("tasj_membership_reg_data", JSON.stringify({
    personalDetails: { firstName: "Pat", lastName: "Lee", email: "pat@example.org", phone: "(202) 555-0134" },
    membershipDetails: { membershipType: "student", emergencyContact: {} },
  }));
  localStorage.setItem("tasj_membership_reg_step", "2");
  render(<MembershipRegistration />);
});
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label + " *"), { target: { value } });

test("contact title follows the selected plan", () => {
  for (const plan of ["yearly", "lifetime", "life_donor", "student"]) {
    fill("Membership type", plan);
    const name = plan === "student" ? "Emergency contact details" : "Spouse contact details";
    expect(screen.getByRole("heading", { name })).toBeTruthy();
  }
});

test("rejects the personal phone and email even with different formatting", () => {
  fill("Phone number", "202-555-0134");
  fill("Email address", "PAT@example.org");
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText(/different from your personal phone/)).toBeTruthy();
  expect(screen.getByText(/different from your personal email/)).toBeTruthy();
  expect(db.createMember).not.toHaveBeenCalled();
});

test("validates the email, reviews the contact and saves it separately from the member", async () => {
  fill("First name", "Casey");
  fill("Last name", "Lee");
  fill("Phone number", "202-555-0123");
  fill("Relationship type", "parent");
  fill("Email address", "invalid");
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText(/please enter a valid email address/i)).toBeTruthy();
  fill("Email address", "casey@example.org");
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText(/casey@example.org/)).toBeTruthy();
  Object.defineProperty(window, "crypto", { configurable: true, value: { randomUUID: () => "test" } });
  db.getMemberByEmail.mockResolvedValue({ data: null });
  db.createMember.mockResolvedValue({ error: null });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("Register Membership"));
  await waitFor(() => expect(db.createMember).toHaveBeenCalledWith(expect.objectContaining({
    emergency_contact: { first_name: "Casey", last_name: "Lee", name: "Casey Lee", email: "casey@example.org", phone: "202-555-0123", relationship: "parent" }
  })));
  expect(await screen.findByText(/pending payment and approval/)).toBeTruthy();
  expect(screen.getByText(/Zelle - info@tasj.org/).textContent).toContain("Venmo - @TASJTreasury");
});
