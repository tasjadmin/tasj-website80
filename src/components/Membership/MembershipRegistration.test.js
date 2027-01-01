import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MembershipRegistration from "./MembershipRegistration";
import { db } from "../../lib/supabase";

jest.mock("../../contexts/SettingsContext", () => ({ useSettings: () => ({ settings: {} }) }));
jest.mock("../../lib/emailService", () => ({}));
jest.mock("../../lib/supabase", () => ({ db: { getMemberByEmail: jest.fn(), createMember: jest.fn() } }));
jest.mock("react-intersection-observer", () => ({ useInView: () => [null, true] }));
jest.mock("react-router-dom", () => ({ useLocation: () => ({ search: "" }), useNavigate: () => jest.fn() }));

beforeEach(() => {
  localStorage.clear();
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
  db.createMember.mockResolvedValue({ error: new Error("stop before payment") });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("Register Membership"));
  await waitFor(() => expect(db.createMember).toHaveBeenCalledWith(expect.objectContaining({
    emergency_contact: { name: "Casey Lee", email: "casey@example.org", phone: "202-555-0123", relationship: "parent" }
  })));
});
