import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesStudentDepartment,
  matchesStudentRosterIdentity,
} from "./studentRosterMatch";

test("roster identity matching ignores case and repeated whitespace", () => {
  assert.equal(
    matchesStudentRosterIdentity(
      { indexNumber: "bc/ict/22/o75", fullName: "  Ama   Boateng " },
      { indexNumber: "BC/ICT/22/O75", fullName: "Ama Boateng" },
    ),
    true,
  );
});

test("class identity matching does not equate zero with the letter O", () => {
  assert.equal(
    matchesStudentRosterIdentity(
      { indexNumber: "BC/ICT/22/075", fullName: "Ama Boateng" },
      { indexNumber: "BC/ICT/22/O75", fullName: "Ama Boateng" },
    ),
    false,
  );
});

test("class identity matching still requires both name and index", () => {
  assert.equal(
    matchesStudentRosterIdentity(
      { indexNumber: "BC/ICT/22/O75", fullName: "Ama Mensah" },
      { indexNumber: "BC/ICT/22/O75", fullName: "Ama Boateng" },
    ),
    false,
  );
});

test("department access is case insensitive but rejects other departments", () => {
  assert.equal(matchesStudentDepartment("  Computer   Science ", "computer science"), true);
  assert.equal(matchesStudentDepartment("Computer Science", "Mathematics"), false);
  assert.equal(matchesStudentDepartment(null, "Computer Science"), false);
});
