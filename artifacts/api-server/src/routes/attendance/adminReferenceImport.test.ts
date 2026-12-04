import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;

const [
  { default: express },
  { default: adminReferenceRouter },
  { issueSessionToken, resolveRequestSession },
  { memoryStore },
] = await Promise.all([
  import("express"),
  import("./adminReference"),
  import("../../lib/authUtils"),
  import("../../lib/attendanceStore"),
]);

test("bulk import supports CSV and XLSX for every catalog section", async () => {
  const original = {
    departmentRecords: [...memoryStore.departmentRecords],
    programmeRecords: [...memoryStore.programmeRecords],
    courseRecords: [...memoryStore.courseRecords],
    locationRecords: [...memoryStore.locationRecords],
    academicConfig: memoryStore.academicConfig,
    departments: [...memoryStore.departments],
    programmes: [...memoryStore.programmes],
    learnedCourses: [...memoryStore.learnedCourses],
    learnedLocations: [...memoryStore.learnedLocations],
    audits: [...memoryStore.audits],
    authSessions: new Map(memoryStore.authSessions),
    persistSnapshot: memoryStore.persistSnapshot,
  };
  memoryStore.persistSnapshot = () => {};

  const app = express();
  app.use(express.json({ limit: "9mb" }));
  app.use((req, _res, next) => {
    resolveRequestSession(req);
    next();
  });
  app.use("/api", adminReferenceRouter);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const token = issueSessionToken({
    userId: "admin_super_1",
    email: "admin@school.edu.gh",
    fullName: "Super Administrator",
    role: "super_admin",
  });
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const importCsv = async (target: string, csvText: string) => {
    const response = await fetch(`${baseUrl}/api/admin/reference/import`, {
      method: "POST",
      headers,
      body: JSON.stringify({ target, csvText }),
    });
    const result = await response.json() as { added: number; skipped: number; errors: string[] };
    assert.equal(response.status, 200);
    return result;
  };
  const importXlsx = async (target: string, rows: (string | number)[][]) => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Catalog").addRows(rows);
    const workbookBytes = await workbook.xlsx.writeBuffer();
    const response = await fetch(`${baseUrl}/api/admin/reference/import`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        target,
        fileBase64: Buffer.from(workbookBytes).toString("base64"),
      }),
    });
    const result = await response.json() as { added: number; skipped: number; errors: string[] };
    assert.equal(response.status, 200);
    return result;
  };

  try {
    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const departmentName = `Creative Arts, ${suffix}`;
    const programmeName = `BA, Visual Design ${suffix}`;

    const departments = await importCsv(
      "departments",
      `Name,Code\n"${departmentName}",CA${suffix}`,
    );
    assert.equal(departments.added, 1);
    assert.deepEqual(departments.errors, []);

    const programmes = await importCsv(
      "programmes",
      `Name,Code,Department Name\n"${programmeName}",BAVD,"${departmentName}"`,
    );
    assert.equal(programmes.added, 1);
    assert.deepEqual(programmes.errors, []);

    const academic = await importCsv(
      "academic",
      "Levels,Semesters,Current Academic Year,Academic Years\n100;200;300,Semester One;Semester Two,2026/2027,2025/2026;2026/2027",
    );
    assert.equal(academic.added, 1);
    assert.deepEqual(academic.errors, []);
    assert.deepEqual(memoryStore.academicConfig.levels, [100, 200, 300]);

    const courses = await importCsv(
      "courses",
      `Code,Title,Department,Programme(s),Level\nCA${suffix},"Design, Foundations","${departmentName}","${programmeName}",100`,
    );
    assert.equal(courses.added, 1);
    assert.deepEqual(courses.errors, []);

    const locations = await importCsv(
      "locations",
      'Location Name,Building\n"Studio, West","Design Block"',
    );
    assert.equal(locations.added, 1);
    assert.deepEqual(locations.errors, []);
    assert.ok(memoryStore.locationRecords.some((location) => location.name === "Studio, West"));

    const excelDepartment = `XLSX Department ${suffix}`;
    const excelProgramme = `XLSX Programme ${suffix}`;
    const excelLocation = `XLSX Studio ${suffix}`;
    const excelImports = [
      await importXlsx("departments", [["Name", "Code"], [excelDepartment, `XD${suffix}`]]),
      await importXlsx(
        "programmes",
        [["Name", "Code", "Department Name"], [excelProgramme, `XP${suffix}`, excelDepartment]],
      ),
      await importXlsx(
        "academic",
        [
          ["Levels", "Semesters", "Current Academic Year", "Academic Years"],
          ["100;200;300;400", "Semester One;Semester Two", "2026/2027", "2025/2026;2026/2027"],
        ],
      ),
      await importXlsx(
        "courses",
        [
          ["Code", "Title", "Department", "Programme(s)", "Level"],
          [`XD${suffix}`, `XLSX Course ${suffix}`, excelDepartment, excelProgramme, 400],
        ],
      ),
      await importXlsx(
        "locations",
        [["Location Name", "Building"], [excelLocation, "Design Block"]],
      ),
    ];
    assert.ok(excelImports.every((result) => result.added === 1 && result.errors.length === 0));
    assert.ok(memoryStore.locationRecords.some((location) => location.name === excelLocation));

    const malformedCsvResponse = await fetch(`${baseUrl}/api/admin/reference/import`, {
      method: "POST",
      headers,
      body: JSON.stringify({ target: "locations", csvText: '"Unclosed location,Building' }),
    });
    assert.equal(malformedCsvResponse.status, 400);
    assert.match(
      (await malformedCsvResponse.json() as { error: string }).error,
      /unclosed quoted field/i,
    );
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    memoryStore.departmentRecords = original.departmentRecords;
    memoryStore.programmeRecords = original.programmeRecords;
    memoryStore.courseRecords = original.courseRecords;
    memoryStore.locationRecords = original.locationRecords;
    memoryStore.academicConfig = original.academicConfig;
    memoryStore.departments = original.departments;
    memoryStore.programmes = original.programmes;
    memoryStore.learnedCourses = original.learnedCourses;
    memoryStore.learnedLocations = original.learnedLocations;
    memoryStore.audits = original.audits;
    memoryStore.authSessions = original.authSessions;
    memoryStore.persistSnapshot = original.persistSnapshot;
  }
});
