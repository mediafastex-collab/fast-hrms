type Env = {
  HRMS_DB: D1Database;
  SESSION_SECRET?: string;
};

type AppUser = {
  id: number;
  email: string;
  role: "Superadmin" | "Employee";
  employeeId?: number;
  employeeName?: string;
};

type Context = EventContext<Env, string, unknown>;

const jsonHeaders = { "Content-Type": "application/json" };
const sessionCookie = "fast_hrms_session";

export const onRequest: PagesFunction<Env> = async (context) => {
  try {
    return await route(context);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Server error";
    return json({ error: message }, 500);
  }
};

async function route(context: Context) {
  const url = new URL(context.request.url);
  // [[path]] catch-all gives an array of segments — join with "/" (not comma) so /tasks/5, /payroll/5 etc. match.
  const rawPath = context.params.path;
  const path = "/" + (Array.isArray(rawPath) ? rawPath.join("/") : rawPath ? String(rawPath) : "");
  const method = context.request.method;
  const db = context.env.HRMS_DB;
  const user = await currentUser(context);

  if (method === "POST" && path === "/login") return login(context);
  if (method === "POST" && path === "/logout") return logout(context);
  if (method === "GET" && path === "/me") return user ? json({ user: { ...user, displayName: displayNameOf(user) } }) : json({ error: "Not authenticated" }, 401);

  if (!user) return json({ error: "Please login first" }, 401);

  if (method === "GET" && path === "/meta") return json(await meta(db));
  if (method === "GET" && path === "/profile") return json({ employee: await employeeForUser(db, user) });
  if (method === "GET" && path === "/employee/summary") return employeeSummary(db, user);
  if (method === "GET" && path === "/attendance") return attendanceList(db, user, url);
  if (method === "POST" && path === "/attendance/check-in") return checkIn(db, user, await readBody(context.request));
  if (method === "POST" && path === "/attendance/check-out") return checkOut(db, user, await readBody(context.request));
  if (method === "POST" && path === "/attendance/break-start") return takeBreak(db, user);
  if (method === "POST" && path === "/attendance/break-end") return endBreak(db, user);
  if (method === "GET" && path === "/leaves") return leaveList(db, user, url);
  if (method === "POST" && path === "/leaves") return applyLeave(db, user, await readBody(context.request));
  if (method === "DELETE" && path.match(/^\/leaves\/\d+$/)) return withdrawLeave(db, user, Number(path.split("/").pop()));
  if (method === "GET" && path === "/payroll") return payrollList(db, user, url);
  if (method === "GET" && path.startsWith("/salary-slips/")) return salarySlip(db, user, Number(path.split("/").pop()));
  if (method === "GET" && path === "/advances") return advanceList(db, user, url);
  if (method === "GET" && path === "/holidays") return holidayList(db);
  if (method === "GET" && path === "/settings") return json({ settings: await companySettings(db) });
  if (method === "GET" && path === "/attendance/month-grid") return monthGrid(db, user, url);
  if (method === "GET" && path === "/attendance-requests") return attendanceRequestList(db, user);
  if (method === "POST" && path === "/attendance-requests") return createAttendanceRequest(db, user, await readBody(context.request));
  if (method === "GET" && path === "/notifications") return notificationsList(db, user);
  if (method === "POST" && path === "/notifications/read-all") return markNotificationsRead(db, user);

  requireAdmin(user);

  if (method === "GET" && path === "/admin/summary") return adminSummary(db);
  if (method === "GET" && path === "/employees") return employeesList(db);
  if (method === "POST" && path === "/employees") return saveEmployee(db, user, await readBody(context.request));
  if (method === "PUT" && path.startsWith("/employees/")) return updateEmployee(db, user, Number(path.split("/").pop()), await readBody(context.request));
  if (method === "POST" && path === "/departments") return createNamed(db, user, "departments", await readBody(context.request));
  if (method === "POST" && path === "/designations") return createNamed(db, user, "designations", await readBody(context.request));
  if (method === "PUT" && path.startsWith("/departments/")) return updateDepartment(db, user, Number(path.split("/").pop()), await readBody(context.request));
  if (method === "DELETE" && path.startsWith("/departments/")) return deleteNamed(db, "departments", "department_id", Number(path.split("/").pop()));
  if (method === "PUT" && path.match(/^\/designations\/\d+$/)) return renameDesignation(db, user, Number(path.split("/").pop()), await readBody(context.request));
  if (method === "DELETE" && path.startsWith("/designations/")) return deleteNamed(db, "designations", "designation_id", Number(path.split("/").pop()));
  if (method === "POST" && path === "/attendance/manual") return manualAttendance(db, user, await readBody(context.request));
  if (method === "POST" && path === "/attendance/day-override") return saveDayOverride(db, user, await readBody(context.request));
  if (method === "POST" && path.match(/^\/attendance-requests\/\d+\/decision$/)) return decideAttendanceRequest(db, user, Number(path.split("/")[2]), await readBody(context.request));
  if (method === "GET" && path === "/attendance.csv") return attendanceCsv(db, user, url);
  if (method === "POST" && path.match(/^\/leaves\/\d+\/decision$/)) return decideLeave(db, user, Number(path.split("/")[2]), await readBody(context.request));
  if (method === "POST" && path === "/leave-types") return saveLeaveType(db, user, await readBody(context.request));
  if (method === "DELETE" && path.startsWith("/leave-types/")) return deleteLeaveType(db, user, Number(path.split("/").pop()));
  if (method === "POST" && path === "/advances") return createAdvance(db, user, await readBody(context.request));
  if (method === "PUT" && path.match(/^\/advances\/\d+$/)) return updateAdvance(db, user, Number(path.split("/").pop()), await readBody(context.request));
  if (method === "DELETE" && path.match(/^\/advances\/\d+$/)) return deleteAdvance(db, user, Number(path.split("/").pop()));
  if (method === "POST" && path === "/payroll/generate") return generatePayroll(db, user, await readBody(context.request));
  if (method === "POST" && path.match(/^\/payroll\/\d+\/pay-in-full$/)) return payInFull(db, user, Number(path.split("/")[2]), await readBody(context.request));
  if (method === "POST" && path.match(/^\/payroll\/\d+\/undo-pay-in-full$/)) return undoPayInFull(db, user, Number(path.split("/")[2]));
  if (method === "PUT" && path.startsWith("/payroll/")) return updateSalary(db, user, Number(path.split("/").pop()), await readBody(context.request));
  if (method === "POST" && path === "/holidays") return saveHoliday(db, user, await readBody(context.request));
  if (method === "PUT" && path.match(/^\/holidays\/\d+$/)) return updateHoliday(db, user, Number(path.split("/").pop()), await readBody(context.request));
  if (method === "DELETE" && path.startsWith("/holidays/")) return deleteHoliday(db, user, Number(path.split("/").pop()));
  if (method === "PUT" && path === "/settings") return saveSettings(db, user, await readBody(context.request));
  if (method === "GET" && path === "/audit-logs") return auditLogs(db);
  if (method === "GET" && path === "/reports/meta") return reportsMeta(db);
  if (method === "GET" && path === "/reports/summary") return reportsSummary(db, url);
  if (method === "GET" && path === "/reports/leaves.csv") return leaveCsv(db, url);
  if (method === "GET" && path === "/reports/salaries.csv") return salaryCsv(db, url);

  return json({ error: "Route not found" }, 404);
}

async function login(context: Context) {
  const body = await readBody(context.request);
  const email = text(body.email).toLowerCase();
  const password = text(body.password);
  if (!email || !password) return json({ error: "Email and password are required" }, 400);

  const row = await context.env.HRMS_DB.prepare(
    `SELECT u.id, u.email, u.password_hash, u.role, e.id AS employeeId, e.full_name AS employeeName
     FROM users u LEFT JOIN employees e ON e.user_id = u.id
     WHERE u.email = ? AND u.is_active = 1`,
  )
    .bind(email)
    .first<Record<string, string | number>>();

  if (!row || !(await verifyPassword(password, String(row.password_hash)))) return json({ error: "Invalid email or password" }, 401);

  const user = compactUser(row);
  const token = await signSession(user, context.env.SESSION_SECRET);
  const secure = new URL(context.request.url).protocol === "https:" ? "; Secure" : "";
  return json(
    { user: { ...user, displayName: displayNameOf(user) } },
    200,
    { "Set-Cookie": `${sessionCookie}=${token}; HttpOnly; Path=/; Max-Age=604800; SameSite=Lax${secure}` },
  );
}

function logout(context: Context) {
  const secure = new URL(context.request.url).protocol === "https:" ? "; Secure" : "";
  return json({ ok: true }, 200, { "Set-Cookie": `${sessionCookie}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${secure}` });
}

async function currentUser(context: Context): Promise<AppUser | null> {
  const token = cookie(context.request, sessionCookie);
  if (!token) return null;
  const user = await verifySession(token, context.env.SESSION_SECRET);
  if (!user) return null;
  const active = await context.env.HRMS_DB.prepare("SELECT is_active FROM users WHERE id = ?").bind(user.id).first<{ is_active: number }>();
  return active?.is_active ? user : null;
}

async function meta(db: D1Database) {
  const [departments, designations] = await Promise.all([
    // The shift fields come along so the department editor opens with what was saved.
    db.prepare("SELECT id, name, shift_min_hours, half_day_min_hours, late_mark_time FROM departments ORDER BY name").all(),
    db.prepare("SELECT id, name FROM designations ORDER BY name").all(),
  ]);
  return { departments: departments.results, designations: designations.results };
}

async function adminSummary(db: D1Database) {
  await settleMissedCheckouts(db);
  const today = dateOnly();
  const monthStart = today.slice(0, 8) + "01";
  const [
    totalEmployees,
    presentToday,
    absentToday,
    pendingLeaveRequests,
    approvedLeavesThisMonth,
    pendingSalaries,
    salaryDoneCount,
    estimatedMonthlyPayroll,
  ] = await Promise.all([
    scalar(db, "SELECT COUNT(*) FROM employees WHERE employment_status = 'Active'"),
    scalar(db, "SELECT COUNT(*) FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE a.attendance_date = ? AND a.status IN ('Present', 'Late', 'Half Day') AND e.employment_status = 'Active'", today),
    scalar(db, "SELECT COUNT(*) FROM employees WHERE employment_status = 'Active'") .then(async (total) => total - await scalar(db, "SELECT COUNT(DISTINCT a.employee_id) FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE a.attendance_date = ? AND e.employment_status = 'Active'", today)),
    scalar(db, "SELECT COUNT(*) FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id WHERE lr.status = 'Pending' AND e.employment_status = 'Active'"),
    scalar(db, "SELECT COUNT(*) FROM leave_requests WHERE status = 'Approved' AND start_date >= ?", monthStart),
    scalar(db, "SELECT COUNT(*) FROM salaries WHERE status = 'Pending'"),
    scalar(db, "SELECT COUNT(*) FROM salaries WHERE status = 'Done'"),
    scalar(db, "SELECT COALESCE(SUM(monthly_salary), 0) FROM employees WHERE employment_status = 'Active'"),
  ]);

  // Actual amount payable for last month, computed from attendance (not a rough
  // sum of monthly salaries).
  const curYear = Number(today.slice(0, 4));
  const curMonth = Number(today.slice(5, 7));
  const lastMonth = curMonth === 1 ? 12 : curMonth - 1;
  const lastMonthYear = curMonth === 1 ? curYear - 1 : curYear;
  const activeEmployees = await db.prepare(employeeSelect("WHERE e.employment_status = 'Active'")).all<Record<string, unknown>>();
  // Anyone already marked paid for that month drops out, so the figure is what
  // still has to go out rather than what the month cost.
  const settled = await db.prepare(
    "SELECT employee_id, net_salary FROM salaries WHERE salary_month = ? AND salary_year = ? AND status = 'Done'",
  ).bind(lastMonth, lastMonthYear).all<{ employee_id: number; net_salary: number }>();
  const paidIds = new Set(settled.results.map((r) => Number(r.employee_id)));
  const paidTotal = settled.results.reduce((sum, r) => sum + (Number(r.net_salary) || 0), 0);

  let lastMonthPayable = 0;
  let lastMonthOutstanding = 0;
  const lastMonthRows = await db.prepare(
    "SELECT * FROM salaries WHERE salary_month = ? AND salary_year = ?",
  ).bind(lastMonth, lastMonthYear).all<Record<string, unknown>>();
  const rowFor = new Map(lastMonthRows.results.map((r) => [Number(r.employee_id), r]));
  for (const employee of activeEmployees.results) {
    // The same figure Payroll shows: attendance, the admin's adjustment and any advance.
    const row = rowFor.get(Number(employee.id));
    let net: number;
    if (row) {
      net = Number((await liveSalary(db, row)).net_salary) || 0;
    } else {
      const days = await monthDayBreakdown(db, employee, lastMonth, lastMonthYear);
      const gross = Number(employee.monthly_salary) || 0;
      const perDay = days.length ? gross / days.length : 0;
      const deductionDays = days.reduce((sum, d) => sum + d.factor, 0);
      net = gross - perDay * deductionDays - await advanceFor(db, Number(employee.id), lastMonth, lastMonthYear);
    }
    lastMonthPayable += net;
    if (!paidIds.has(Number(employee.id))) lastMonthOutstanding += net;
  }

  // What is waiting on the admin, and who is away today.
  const [onLeaveToday, pendingCorrections, missedCheckouts] = await Promise.all([
    scalar(db, `SELECT COUNT(DISTINCT lr.employee_id) FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id
      WHERE lr.status = 'Approved' AND lr.start_date <= ? AND lr.end_date >= ? AND e.employment_status = 'Active'`, today, today),
    scalar(db, `SELECT COUNT(*) FROM attendance_requests ar JOIN employees e ON e.id = ar.employee_id
      WHERE ar.status = 'Pending' AND e.employment_status = 'Active'`),
    scalar(db, `SELECT COUNT(*) FROM attendance a JOIN employees e ON e.id = a.employee_id
      WHERE a.missed_checkout = 1 AND a.attendance_date >= ? AND e.employment_status = 'Active'`, addDaysYmd(today, -7)),
  ]);

  return json({
    summary: {
      totalEmployees,
      presentToday,
      absentToday,
      pendingLeaveRequests,
      approvedLeavesThisMonth,
      pendingSalaries,
      salaryDoneCount,
      estimatedMonthlyPayroll,
      lastMonthPayable: Math.round(lastMonthPayable),
      lastMonthOutstanding: Math.round(lastMonthOutstanding),
      lastMonthPaid: Math.round(paidTotal),
      lastMonthLabel: `${monthName(lastMonth)} ${lastMonthYear}`,
      onLeaveToday, pendingCorrections, missedCheckouts,
    },
  });
}

async function employeeSummary(db: D1Database, user: AppUser) {
  await settleMissedCheckouts(db);
  const employee = await employeeForUser(db, user);
  const today = dateOnly();
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const monthStart = `${year}-${pad(month)}-01`;
  const monthEnd = `${year}-${pad(month)}-31`;
  const [todayAttendance, attendanceRows, recentLeaves, currentSalary, latestSalary, paidLeave, upcomingLeaves, upcomingHolidays] = await Promise.all([
    db.prepare("SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?").bind(employee.id, today).first(),
    db.prepare("SELECT status, COUNT(*) AS count FROM attendance WHERE employee_id = ? AND attendance_date BETWEEN ? AND ? GROUP BY status").bind(employee.id, monthStart, monthEnd).all(),
    db.prepare(
      `SELECT lr.*, lt.name AS leave_type_name, lt.is_paid
       FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ? ORDER BY lr.created_at DESC LIMIT 5`,
    ).bind(employee.id).all(),
    db.prepare("SELECT * FROM salaries WHERE employee_id = ? AND salary_month = ? AND salary_year = ?").bind(employee.id, month, year).first(),
    db.prepare("SELECT * FROM salaries WHERE employee_id = ? ORDER BY salary_year DESC, salary_month DESC LIMIT 1").bind(employee.id).first(),
    scalar(db, "SELECT COALESCE(SUM(monthly_balance), 0) FROM leave_types WHERE is_paid = 1"),
    // Approved leave that hasn't finished yet.
    db.prepare(
      `SELECT lr.*, lt.name AS leave_type_name, lt.is_paid
       FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ? AND lr.status = 'Approved' AND lr.end_date >= ? ORDER BY lr.start_date ASC LIMIT 5`,
    ).bind(employee.id, today).all(),
    // Company holidays from today onward.
    db.prepare("SELECT id, name, holiday_date, description FROM holidays WHERE holiday_date >= ? ORDER BY holiday_date ASC LIMIT 5").bind(today).all(),
  ]);
  const monthAttendance = { present: 0, late: 0, halfDay: 0, absent: 0, leave: 0 };
  for (const row of attendanceRows.results as Array<{ status: string; count: number }>) {
    if (row.status === "Present") monthAttendance.present = row.count;
    if (row.status === "Late") monthAttendance.late = row.count;
    if (row.status === "Half Day") monthAttendance.halfDay = row.count;
    if (row.status === "Absent") monthAttendance.absent = row.count;
    if (row.status === "On Leave") monthAttendance.leave = row.count;
  }
  // Days this week the system counted as leave because nobody checked out.
  const missedDays = (await db.prepare(
    "SELECT attendance_date FROM attendance WHERE employee_id = ? AND missed_checkout = 1 AND attendance_date >= ? ORDER BY attendance_date DESC",
  ).bind(employee.id, addDaysYmd(today, -7)).all<{ attendance_date: string }>()).results.map((r) => r.attendance_date);
  if (todayAttendance) await attachBreaks(db, [todayAttendance as Record<string, unknown>]);
  return json({ summary: { todayAttendance, monthAttendance, leaveBalance: paidLeave, recentLeaves: recentLeaves.results, currentSalary, latestSalary, upcomingLeaves: upcomingLeaves.results, upcomingHolidays: upcomingHolidays.results, missedDays,
    shift: await effectiveShift(db, employee as Record<string, unknown>) } });
}

async function employeesList(db: D1Database) {
  const employees = await db.prepare(employeeSelect("ORDER BY e.created_at DESC")).all();
  return json({ employees: employees.results, ...(await meta(db)) });
}

async function saveEmployee(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  const email = text(body.email).toLowerCase();
  const password = text(body.password) || "password123";
  validateEmployee(body);
  const hash = await hashPassword(password);
  const isActive = (text(body.employment_status) || "Active") === "Active" ? 1 : 0;
  const userResult = await db.prepare("INSERT INTO users (email, password_hash, role, is_active) VALUES (?, ?, 'Employee', ?)").bind(email, hash, isActive).run();
  const userId = userResult.meta.last_row_id;
  const result = await db.prepare(
    `INSERT INTO employees (user_id, employee_code, full_name, email, phone, department_id, designation_id, joining_date, monthly_salary,
      employment_status, address, bank_name, account_number, ifsc_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(userId, text(body.employee_code), text(body.full_name), email, text(body.phone), numOrNull(body.department_id), numOrNull(body.designation_id), text(body.joining_date), number(body.monthly_salary), text(body.employment_status) || "Active", text(body.address), text(body.bank_name), text(body.account_number), text(body.ifsc_code))
    .run();
  await audit(db, actor, "Employee added", "employees", result.meta.last_row_id, text(body.full_name));
  return json({ ok: true });
}

async function updateEmployee(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  validateEmployee(body);
  const existing = await db.prepare("SELECT user_id FROM employees WHERE id = ?").bind(id).first<{ user_id: number }>();
  if (!existing) return json({ error: "Employee not found" }, 404);
  const statusVal = text(body.employment_status) || "Active";
  await db.prepare(
    `UPDATE employees SET employee_code = ?, full_name = ?, email = ?, phone = ?, department_id = ?, designation_id = ?, joining_date = ?,
      monthly_salary = ?, employment_status = ?, address = ?, bank_name = ?, account_number = ?, ifsc_code = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  )
    .bind(text(body.employee_code), text(body.full_name), text(body.email).toLowerCase(), text(body.phone), numOrNull(body.department_id), numOrNull(body.designation_id), text(body.joining_date), number(body.monthly_salary), statusVal, text(body.address), text(body.bank_name), text(body.account_number), text(body.ifsc_code), id)
    .run();
  const isActive = statusVal === "Active" ? 1 : 0;
  await db.prepare("UPDATE users SET email = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(text(body.email).toLowerCase(), isActive, existing.user_id).run();
  if (text(body.password)) {
    await db.prepare("UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(await hashPassword(text(body.password)), existing.user_id).run();
  }
  await audit(db, actor, "Employee edited", "employees", id, text(body.full_name));
  return json({ ok: true });
}

async function createNamed(db: D1Database, actor: AppUser, table: "departments" | "designations", body: Record<string, unknown>) {
  const name = text(body.name);
  if (!name) return json({ error: "Name is required" }, 400);
  const clash = await db.prepare(`SELECT 1 FROM ${table} WHERE LOWER(name) = LOWER(?)`).bind(name).first();
  if (clash) return json({ error: `"${name}" already exists` }, 400);
  const result = await db.prepare(`INSERT INTO ${table} (name) VALUES (?)`).bind(name).run();
  await audit(db, actor, `${table.slice(0, -1)} added`, table, result.meta.last_row_id, name);
  return json({ ok: true });
}

async function renameDesignation(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  const name = text(body.name);
  if (!name) return json({ error: "Name is required" }, 400);
  const clash = await db.prepare("SELECT 1 FROM designations WHERE LOWER(name) = LOWER(?) AND id != ?").bind(name, id).first();
  if (clash) return json({ error: `"${name}" already exists` }, 400);
  await db.prepare("UPDATE designations SET name = ? WHERE id = ?").bind(name, id).run();
  await audit(db, actor, "Designation renamed", "designations", id, name);
  return json({ ok: true });
}

async function updateDepartment(db: D1Database, user: AppUser, id: number, body: Record<string, unknown>) {
  requireAdmin(user);
  const name = text(body.name);
  if (!name) return json({ error: "Department name is required" }, 400);
  const clash = await db.prepare("SELECT 1 FROM departments WHERE LOWER(name) = LOWER(?) AND id != ?").bind(name, id).first();
  if (clash) return json({ error: `"${name}" already exists` }, 400);
  const lateTime = /^\d{2}:\d{2}$/.test(text(body.late_mark_time)) ? text(body.late_mark_time) : null;
  await db.prepare("UPDATE departments SET name = ?, shift_min_hours = ?, half_day_min_hours = ?, late_mark_time = ? WHERE id = ?")
    .bind(name, numOrNull(body.shift_min_hours), numOrNull(body.half_day_min_hours), lateTime, id).run();
  await audit(db, user, "Department edited", "departments", id, name);
  return json({ ok: true });
}

async function deleteNamed(db: D1Database, table: "departments" | "designations", field: "department_id" | "designation_id", id: number) {
  const used = await scalar(db, `SELECT COUNT(*) FROM employees WHERE ${field} = ?`, id);
  if (used) return json({ error: `${used} employee${used === 1 ? " is" : "s are"} still in it. Move them first.` }, 400);
  await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
  return json({ ok: true });
}

async function attendanceList(db: D1Database, user: AppUser, url: URL) {
  await settleMissedCheckouts(db);
  const rows = await attendanceRows(db, user, url);
  const overrides = await overridesWithoutAttendance(db, user, url);
  // Everyone is offered in the picker — inactive people last — so a former
  // employee's record is one selection away, but never in the default view.
  const employees = user.role === "Superadmin" ? (await db.prepare(employeeSelect(everyoneOrder)).all()).results : undefined;

  // The same day-by-day verdicts payroll uses, so the calendar and the salary
  // can never disagree: one person if one is picked, otherwise everyone active.
  const start = url.searchParams.get("start") || dateOnly();
  const month = Number(start.slice(5, 7));
  const year = Number(start.slice(0, 4));
  const picked = user.role === "Employee" ? user.employeeId : Number(url.searchParams.get("employeeId")) || null;
  const people = picked
    ? (await db.prepare(employeeSelect("WHERE e.id = ?")).bind(picked).all<Record<string, unknown>>()).results
    : (await db.prepare(employeeSelect("WHERE e.employment_status = 'Active' ORDER BY e.full_name")).all<Record<string, unknown>>()).results;
  const breakdown: Record<string, { name: string; perDay: number; days: Array<DayFactor & { cost: number }> }> = {};
  for (const person of people) {
    const days = await monthDayBreakdown(db, person, month, year);
    const perDay = days.length ? (Number(person.monthly_salary) || 0) / days.length : 0;
    breakdown[String(person.id)] = {
      name: String(person.full_name),
      perDay,
      days: days.map((d) => ({ ...d, cost: Math.round(perDay * d.factor) })),
    };
  }
  return json({ attendance: rows, overrides, employees, breakdown });
}

async function attendanceRows(db: D1Database, user: AppUser, url: URL) {
  const start = url.searchParams.get("start") || "1900-01-01";
  const end = url.searchParams.get("end") || "2999-12-31";
  const employeeId = url.searchParams.get("employeeId");
  const params: unknown[] = [start, end];
  let where = "WHERE a.attendance_date BETWEEN ? AND ?";
  if (user.role === "Employee") {
    where += " AND a.employee_id = ?";
    params.push(user.employeeId);
  } else if (employeeId) {
    where += " AND a.employee_id = ?";
    params.push(employeeId);
  } else {
    // Former employees stay out of the everyone-view; pick them to see them.
    where += " AND e.employment_status = 'Active'";
  }
  const departmentId = url.searchParams.get("departmentId");
  if (user.role === "Superadmin" && departmentId) {
    where += " AND e.department_id = ?";
    params.push(departmentId);
  }
  const result = await db.prepare(
    `SELECT a.*, e.full_name AS employee_name, e.employee_code, d.name AS department_name,
       o.day_type AS override_type, o.reason AS override_reason
     FROM attendance a JOIN employees e ON e.id = a.employee_id
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN attendance_day_overrides o ON o.employee_id = a.employee_id AND o.day = a.attendance_date
     ${where} ORDER BY a.attendance_date DESC, e.full_name`,
  ).bind(...params).all();
  return attachBreaks(db, result.results as Array<Record<string, unknown>>);
}

// The admin's decisions for days that have no attendance row at all (no
// check-in), so the calendar can show "Paid by admin" on those too.
async function overridesWithoutAttendance(db: D1Database, user: AppUser, url: URL) {
  const start = url.searchParams.get("start") || "1900-01-01";
  const end = url.searchParams.get("end") || "2999-12-31";
  const employeeId = user.role === "Employee" ? user.employeeId : url.searchParams.get("employeeId");
  if (!employeeId) return [];
  const rows = await db.prepare(
    `SELECT o.employee_id, o.day, o.day_type, o.reason, e.full_name AS employee_name
     FROM attendance_day_overrides o JOIN employees e ON e.id = o.employee_id
     WHERE o.employee_id = ? AND o.day BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.employee_id = o.employee_id AND a.attendance_date = o.day)`,
  ).bind(employeeId, start, end).all();
  return rows.results;
}

// A day that was checked into but never checked out — usually because someone
// left on a break and never came back to the screen — counts as leave once it
// is over. Runs whenever attendance is read; the partial index means it touches
// only the handful of still-open rows. An admin can overrule any such day from
// the month view.
async function settleMissedCheckouts(db: D1Database) {
  const today = dateOnly();
  const open = await db.prepare(
    `SELECT a.id, a.attendance_date, e.user_id, e.full_name
     FROM attendance a JOIN employees e ON e.id = a.employee_id
     WHERE a.check_out IS NULL AND a.missed_checkout = 0 AND a.attendance_date < ? AND a.check_in IS NOT NULL`,
  ).bind(today).all<{ id: number; attendance_date: string; user_id: number; full_name: string }>();
  if (!open.results.length) return;
  // Only recent days are worth telling anyone about; older ones are settled quietly.
  const recent = addDaysYmd(today, -3);
  for (const row of open.results) {
    await db.prepare("UPDATE attendance_breaks SET break_end = break_start WHERE attendance_id = ? AND break_end IS NULL").bind(row.id).run();
    await db.prepare(
      `UPDATE attendance SET status = 'On Leave', missed_checkout = 1, total_hours = 0,
         break_end = COALESCE(break_end, break_start), notes = 'Did not check out — counted as leave', updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).bind(row.id).run();
    if (row.attendance_date >= recent) {
      await notify(db, row.user_id, "Counted as leave", `You did not check out on ${row.attendance_date}, so that day is counted as leave. Ask your admin if this is wrong.`);
      await notifyAdmins(db, "Missed check-out", `${row.full_name} did not check out on ${row.attendance_date}; the day is counted as leave.`);
    }
  }
}

async function checkIn(db: D1Database, user: AppUser, body: Record<string, unknown>) {
  await settleMissedCheckouts(db);
  const employee = await employeeForUser(db, user);
  // The department's late time if it has one, otherwise the company's.
  const shift = await effectiveShift(db, employee as Record<string, unknown>);
  const time = timeOnly();
  const status = time > shift.late_mark_time ? "Late" : "Present";
  const reason = text(body.late_checkin_reason) || null;
  const result = await db.prepare("INSERT OR IGNORE INTO attendance (employee_id, attendance_date, check_in, status, late_checkin_reason) VALUES (?, ?, ?, ?, ?)")
    .bind(employee.id, dateOnly(), time, status, reason).run();
  if (!result.meta.changes) return json({ error: "You have already checked in today" }, 400);
  return json({ ok: true });
}

async function checkOut(db: D1Database, user: AppUser, body: Record<string, unknown>) {
  const employee = await employeeForUser(db, user);
  const current = await db.prepare("SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?").bind(employee.id, dateOnly()).first<Record<string, string>>();
  if (!current?.check_in) return json({ error: "Check in first" }, 400);
  if (current.check_out) return json({ error: "You have already checked out today" }, 400);
  const shift = await effectiveShift(db, employee as Record<string, unknown>);
  const checkOutTime = timeOnly();
  // If a break is still open, close it at checkout time.
  await db.prepare("UPDATE attendance_breaks SET break_end = ? WHERE attendance_id = ? AND break_end IS NULL").bind(checkOutTime, current.id).run();
  // Worked hours = span minus every break taken today.
  const breakHours = await breakHoursFor(db, current);
  const hours = Math.max(0, hoursBetween(current.check_in, checkOutTime) - breakHours);
  // Same rule as salary: full-day hours keep Present/Late, half-day hours make a
  // half day, anything shorter is not a working day.
  const status = hours >= shift.shift_min_hours ? current.status : hours >= shift.half_day_min_hours ? "Half Day" : "Absent";
  const reason = text(body.early_checkout_reason) || null;
  await db.prepare("UPDATE attendance SET check_out = ?, total_hours = ?, status = ?, early_checkout_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .bind(checkOutTime, hours, status, reason, current.id).run();
  return json({ ok: true });
}

async function takeBreak(db: D1Database, user: AppUser) {
  const employee = await employeeForUser(db, user);
  const current = await db.prepare("SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?").bind(employee.id, dateOnly()).first<Record<string, string>>();
  if (!current?.check_in) return json({ error: "Check in first" }, 400);
  if (current.check_out) return json({ error: "You have already checked out today" }, 400);
  const open = await db.prepare("SELECT id FROM attendance_breaks WHERE attendance_id = ? AND break_end IS NULL").bind(current.id).first();
  if (open) return json({ error: "You are already on a break" }, 400);
  const time = timeOnly();
  await db.prepare("INSERT INTO attendance_breaks (attendance_id, break_start) VALUES (?, ?)").bind(current.id, time).run();
  // Mirror the latest break onto the legacy columns for backward compatibility.
  await db.prepare("UPDATE attendance SET break_start = ?, break_end = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(time, current.id).run();
  return json({ ok: true });
}

async function endBreak(db: D1Database, user: AppUser) {
  const employee = await employeeForUser(db, user);
  const current = await db.prepare("SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?").bind(employee.id, dateOnly()).first<Record<string, string>>();
  if (!current) return json({ error: "Check in first" }, 400);
  const open = await db.prepare("SELECT id FROM attendance_breaks WHERE attendance_id = ? AND break_end IS NULL").bind(current.id).first<{ id: number }>();
  if (!open) return json({ error: "You are not on a break" }, 400);
  const time = timeOnly();
  await db.prepare("UPDATE attendance_breaks SET break_end = ? WHERE id = ?").bind(time, open.id).run();
  await db.prepare("UPDATE attendance SET break_end = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(time, current.id).run();
  return json({ ok: true });
}

// Total closed-break hours for one attendance row (multi-break aware, legacy fallback).
async function breakHoursFor(db: D1Database, attendance: Record<string, string>) {
  const rows = await db.prepare("SELECT break_start, break_end FROM attendance_breaks WHERE attendance_id = ?").bind(attendance.id).all<{ break_start: string; break_end: string | null }>();
  if (rows.results.length) {
    return rows.results.reduce((sum, b) => sum + (b.break_end ? hoursBetween(b.break_start, b.break_end) : 0), 0);
  }
  return attendance.break_start && attendance.break_end ? hoursBetween(attendance.break_start, attendance.break_end) : 0;
}

// Attach a `breaks` array to attendance rows in one batched query.
async function attachBreaks(db: D1Database, rows: Array<Record<string, unknown>>) {
  const ids = rows.map((r) => Number(r.id)).filter(Boolean);
  if (!ids.length) return rows;
  const byAttendance = new Map<number, Array<Record<string, unknown>>>();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const result = await db.prepare(
      `SELECT id, attendance_id, break_start, break_end, reason FROM attendance_breaks WHERE attendance_id IN (${chunk.map(() => "?").join(",")}) ORDER BY break_start`,
    ).bind(...chunk).all<Record<string, unknown>>();
    for (const b of result.results) {
      const key = Number(b.attendance_id);
      if (!byAttendance.has(key)) byAttendance.set(key, []);
      byAttendance.get(key)!.push(b);
    }
  }
  for (const row of rows) row.breaks = byAttendance.get(Number(row.id)) ?? [];
  return rows;
}

async function manualAttendance(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  const checkInAt = text(body.check_in);
  const checkOutAt = text(body.check_out);
  const breakStart = text(body.break_start) || null;
  const breakEnd = text(body.break_end) || null;
  let hours = checkInAt && checkOutAt ? hoursBetween(checkInAt, checkOutAt) : 0;
  if (breakStart && breakEnd) {
    hours = Math.max(0, hours - hoursBetween(breakStart, breakEnd));
  }
  await db.prepare(
    `INSERT INTO attendance (employee_id, attendance_date, check_in, check_out, break_start, break_end, total_hours, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(employee_id, attendance_date) DO UPDATE SET check_in = excluded.check_in, check_out = excluded.check_out,
       break_start = excluded.break_start, break_end = excluded.break_end, total_hours = excluded.total_hours, 
       status = excluded.status, missed_checkout = 0, notes = NULL, updated_at = CURRENT_TIMESTAMP`,
  )
    .bind(number(body.employee_id), text(body.attendance_date), checkInAt || null, checkOutAt || null, breakStart, breakEnd, hours, text(body.status) || "Present")
    .run();
  await audit(db, actor, "Attendance edited", "attendance", number(body.employee_id), text(body.attendance_date));
  return json({ ok: true });
}

async function attendanceCsv(db: D1Database, user: AppUser, url: URL) {
  const rows = await attendanceRows(db, user, url) as Array<Record<string, unknown>>;
  const header = ["Employee", "Employee ID", "Department", "Date", "Check in", "Check out", "Breaks", "Hours", "Status"];
  const lines = rows.map((row) => {
    const breaks = (row.breaks as Array<Record<string, unknown>> | undefined ?? [])
      .map((b) => `${b.break_start}-${b.break_end ?? "…"}`).join("; ");
    return [row.employee_name, row.employee_code, row.department_name, row.attendance_date, row.check_in, row.check_out, breaks, row.total_hours, row.status].map(csvCell).join(",");
  });
  return new Response([header.join(","), ...lines].join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=attendance.csv" } });
}

async function leaveList(db: D1Database, user: AppUser, url: URL) {
  const leaveTypes = (await db.prepare("SELECT * FROM leave_types ORDER BY name").all()).results;
  const picked = url.searchParams.get("employeeId");
  const employeeFilter = user.role === "Employee" || picked ? "WHERE lr.employee_id = ?" : "WHERE e.employment_status = 'Active'";
  const bind = user.role === "Employee" ? [user.employeeId] : picked ? [picked] : [];
  const leaves = await db.prepare(
    `SELECT lr.*, e.full_name AS employee_name, lt.name AS leave_type_name, lt.is_paid
     FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id JOIN leave_types lt ON lt.id = lr.leave_type_id
     ${employeeFilter} ORDER BY (lr.status = 'Pending') DESC, lr.start_date DESC`,
  ).bind(...bind).all();
  const employees = user.role === "Superadmin" ? (await db.prepare(employeeSelect(everyoneOrder)).all()).results : undefined;
  // What each paid type allows, and what this person has already used this year.
  let balances: Array<Record<string, unknown>> | undefined;
  if (user.role === "Employee") {
    const year = dateOnly().slice(0, 4);
    balances = (await db.prepare(
      `SELECT lt.id, lt.name, lt.is_paid, lt.yearly_balance,
         COALESCE((SELECT SUM(lr.days) FROM leave_requests lr WHERE lr.leave_type_id = lt.id AND lr.employee_id = ?
           AND lr.status = 'Approved' AND substr(lr.start_date, 1, 4) = ?), 0) AS used
       FROM leave_types lt ORDER BY lt.name`,
    ).bind(user.employeeId, year).all()).results;
  }
  const withDays = (leaves.results as Array<Record<string, unknown>>).map((r) => ({ ...r, day_list: leaveDaysOf(r) }));
  return json({ leaves: withDays, leaveTypes, employees, balances });
}

type LeaveDay = { day: string; portion: "full" | "half" };

// The days a request covers. New requests list each day with full or half;
// older ones are a plain range of full days.
function leaveDaysOf(row: { start_date?: unknown; end_date?: unknown; day_breakdown?: unknown }): LeaveDay[] {
  try {
    const parsed = JSON.parse(String(row.day_breakdown ?? "")) as LeaveDay[];
    if (Array.isArray(parsed) && parsed.length) return parsed;
  } catch { /* legacy range */ }
  const out: LeaveDay[] = [];
  for (let d = String(row.start_date); d <= String(row.end_date); d = addDaysYmd(d, 1)) out.push({ day: d, portion: "full" });
  return out;
}

async function applyLeave(db: D1Database, user: AppUser, body: Record<string, unknown>) {
  const employee = await employeeForUser(db, user);
  // Either a list of days, each full or half, or (older clients) a range.
  let picked: LeaveDay[] = Array.isArray(body.days)
    ? (body.days as Array<Record<string, unknown>>).map((d) => ({ day: text(d.day), portion: text(d.portion) === "half" ? "half" as const : "full" as const }))
    : leaveDaysOf({ start_date: text(body.start_date), end_date: text(body.end_date) });
  picked = picked.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day));
  const unique = new Map(picked.map((d) => [d.day, d]));
  picked = [...unique.values()].sort((a, b) => a.day.localeCompare(b.day));
  if (!picked.length) return json({ error: "Pick at least one day" }, 400);

  // Sundays and holidays are already off.
  const holidays = new Set((await db.prepare("SELECT holiday_date FROM holidays WHERE holiday_date BETWEEN ? AND ?")
    .bind(picked[0].day, picked[picked.length - 1].day).all<{ holiday_date: string }>()).results.map((h) => h.holiday_date));
  const offDay = picked.find((d) => new Date(`${d.day}T00:00:00Z`).getUTCDay() === 0 || holidays.has(d.day));
  if (offDay) return json({ error: `${offDay.day} is already a day off (Sunday or holiday). Remove it.` }, 400);

  // No day twice across requests that are still standing.
  const existing = await db.prepare(
    "SELECT start_date, end_date, day_breakdown FROM leave_requests WHERE employee_id = ? AND status != 'Rejected' AND end_date >= ? AND start_date <= ?",
  ).bind(employee.id, picked[0].day, picked[picked.length - 1].day).all<Record<string, unknown>>();
  const taken = new Set(existing.results.flatMap((r) => leaveDaysOf(r).map((d) => d.day)));
  const clash = picked.find((d) => taken.has(d.day));
  if (clash) return json({ error: `You already asked for leave on ${clash.day}.` }, 400);

  const days = picked.reduce((n, d) => n + (d.portion === "half" ? 0.5 : 1), 0);
  const start = picked[0].day, end = picked[picked.length - 1].day;
  const result = await db.prepare(
    "INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, days, reason, day_breakdown) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(employee.id, number(body.leave_type_id), start, end, days, text(body.reason), JSON.stringify(picked)).run();
  await notify(db, user.id, "Leave applied", "Your leave request was submitted.");
  await notifyAdmins(db, "Leave request", `${displayNameOf(user)} asked for ${days} day${days === 1 ? "" : "s"} of leave from ${start}.`);
  return json({ ok: true, id: result.meta.last_row_id });
}

// An employee takes back their own request: any time while it is pending, or
// after approval as long as none of it has started.
async function withdrawLeave(db: D1Database, user: AppUser, id: number) {
  const row = await db.prepare("SELECT * FROM leave_requests WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!row) return json({ error: "Leave request not found" }, 404);
  if (user.role !== "Superadmin" && Number(row.employee_id) !== user.employeeId) return json({ error: "Not allowed" }, 403);
  if (row.status === "Rejected") return json({ error: "This request was already rejected." }, 400);
  if (row.status === "Approved" && String(row.start_date) <= dateOnly()) {
    return json({ error: "This leave has already started, so it can't be withdrawn. Ask your admin." }, 400);
  }
  await db.prepare("DELETE FROM leave_requests WHERE id = ?").bind(id).run();
  const who = await db.prepare("SELECT full_name FROM employees WHERE id = ?").bind(row.employee_id).first<{ full_name: string }>();
  await notifyAdmins(db, "Leave withdrawn", `${who?.full_name ?? "An employee"} withdrew their ${row.status === "Approved" ? "approved" : "pending"} leave from ${row.start_date}.`);
  await audit(db, user, "Leave withdrawn", "leave_requests", id, `${row.start_date} → ${row.end_date}`);
  return json({ ok: true });
}

async function decideLeave(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  const status = text(body.status);
  if (!["Approved", "Rejected"].includes(status)) return json({ error: "Invalid leave status" }, 400);
  await db.prepare("UPDATE leave_requests SET status = ?, admin_note = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .bind(status, text(body.admin_note), actor.id, id).run();
  const target = await db.prepare("SELECT e.user_id FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id WHERE lr.id = ?").bind(id).first<{ user_id: number }>();
  if (target) await notify(db, target.user_id, `Leave ${status.toLowerCase()}`, `Your leave request was ${status.toLowerCase()}.`);
  await audit(db, actor, `Leave ${status.toLowerCase()}`, "leave_requests", id, text(body.admin_note));
  return json({ ok: true });
}

async function saveLeaveType(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  const name = text(body.name);
  if (!name) return json({ error: "Leave type name is required" }, 400);
  const result = await db.prepare(
    `INSERT INTO leave_types (name, is_paid, monthly_balance, yearly_balance) VALUES (?, ?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET is_paid = excluded.is_paid, monthly_balance = excluded.monthly_balance,
       yearly_balance = excluded.yearly_balance, updated_at = CURRENT_TIMESTAMP`,
  ).bind(name, number(body.is_paid) ? 1 : 0, number(body.monthly_balance), number(body.yearly_balance)).run();
  await audit(db, actor, "Leave type saved", "leave_types", result.meta.last_row_id, name);
  return json({ ok: true });
}

async function deleteLeaveType(db: D1Database, actor: AppUser, id: number) {
  const used = await scalar(db, "SELECT COUNT(*) FROM leave_requests WHERE leave_type_id = ?", id);
  if (used) return json({ error: "Cannot delete while leave requests are using it" }, 400);
  await db.prepare("DELETE FROM leave_types WHERE id = ?").bind(id).run();
  await audit(db, actor, "Leave type deleted", "leave_types", id, "");
  return json({ ok: true });
}

async function payrollList(db: D1Database, user: AppUser, url: URL) {
  await settleMissedCheckouts(db);
  // Same period filter for both roles. Current & future months are never shown
  // (payroll is only generated for completed months).
  const period = url.searchParams.get("period") || "Last Month";
  const conditions: string[] = [];
  const params: unknown[] = [];
  const picked = url.searchParams.get("employeeId");
  if (user.role === "Employee") {
    conditions.push("s.employee_id = ?");
    params.push(user.employeeId);
  } else if (picked) {
    conditions.push("s.employee_id = ?");
    params.push(picked);
  } else {
    conditions.push("e.employment_status = 'Active'");
  }

  const todayStr = dateOnly();
  const curIndex = Number(todayStr.slice(0, 4)) * 12 + Number(todayStr.slice(5, 7));
  if (period === "Custom") {
    const month = Number(url.searchParams.get("month"));
    const year = Number(url.searchParams.get("year"));
    if (!month || !year || year * 12 + month >= curIndex) return json({ salaries: [] });
    conditions.push("s.salary_month = ? AND s.salary_year = ?");
    params.push(month, year);
  } else {
    const monthsFor: Record<string, number> = { "Last Month": 1, "Last 3 Months": 3, "Last 6 Months": 6, "Last 12 Months": 12 };
    const n = monthsFor[period] ?? 1;
    // The N calendar months strictly before the current month.
    const hi = curIndex - 1;
    const lo = curIndex - n;
    conditions.push("(s.salary_year * 12 + s.salary_month) BETWEEN ? AND ?");
    params.push(lo, hi);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await db.prepare(
    `SELECT s.*, e.full_name AS employee_name, e.employee_code
     FROM salaries s JOIN employees e ON e.id = s.employee_id
     ${where}
     ORDER BY s.salary_year DESC, s.salary_month DESC, e.full_name ASC`,
  ).bind(...params).all<Record<string, unknown>>();

  const salaries = [];
  for (const row of rows.results) {
    const m = Number(row.salary_month), y = Number(row.salary_year);
    const waived = await db.prepare(
      `SELECT COUNT(*) AS n FROM attendance_day_overrides WHERE employee_id = ? AND day BETWEEN ? AND ? AND (reason LIKE ? OR reason LIKE ?)`,
    ).bind(row.employee_id, `${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(daysInMonthCount(y, m))}`, WAIVED_REASON, HALVED_REASON).first<{ n: number }>();
    salaries.push({ ...(await liveSalary(db, row)), waived_days: Number(waived?.n) || 0 });
  }
  return json({ salaries });
}

// ---- Advances ----

// Total of advances to recover from one employee's salary for one month.
async function advanceFor(db: D1Database, employeeId: number, month: number, year: number) {
  const row = await db.prepare(
    "SELECT COALESCE(SUM(amount), 0) AS total FROM salary_advances WHERE employee_id = ? AND deduct = 1 AND deduct_month = ? AND deduct_year = ?",
  ).bind(employeeId, month, year).first<{ total: number }>();
  return Math.round(Number(row?.total) || 0);
}

// The month after a date: "upcoming salary" for an advance given on that day.
function monthAfter(ymd: string) {
  const y = Number(ymd.slice(0, 4)), m = Number(ymd.slice(5, 7));
  return m === 12 ? { month: 1, year: y + 1 } : { month: m + 1, year: y };
}

async function salaryIsPaid(db: D1Database, employeeId: number, month: number, year: number) {
  return Boolean(await db.prepare(
    "SELECT 1 FROM salaries WHERE employee_id = ? AND salary_month = ? AND salary_year = ? AND status = 'Done'",
  ).bind(employeeId, month, year).first());
}

async function advanceList(db: D1Database, user: AppUser, url: URL) {
  const picked = user.role === "Employee" ? String(user.employeeId) : url.searchParams.get("employeeId");
  const rows = await db.prepare(
    `SELECT a.*, e.full_name AS employee_name,
       (SELECT s.status FROM salaries s WHERE s.employee_id = a.employee_id AND s.salary_month = a.deduct_month AND s.salary_year = a.deduct_year) AS salary_status
     FROM salary_advances a JOIN employees e ON e.id = a.employee_id
     WHERE ${picked ? "a.employee_id = ?" : "e.employment_status = 'Active'"}
     ORDER BY a.given_on DESC, a.id DESC`,
  ).bind(...(picked ? [picked] : [])).all();
  return json({ advances: rows.results });
}

function readAdvanceDeduct(body: Record<string, unknown>, givenOn: string) {
  const deduct = body.deduct === false || body.deduct === 0 || body.deduct === "0" || body.deduct === "no" ? 0 : 1;
  const fallback = monthAfter(givenOn);
  const month = deduct ? (number(body.deduct_month) || fallback.month) : null;
  const year = deduct ? (number(body.deduct_year) || fallback.year) : null;
  return { deduct, month, year };
}

async function createAdvance(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  const employeeId = number(body.employee_id);
  const amount = Math.round(Number(body.amount) || 0);
  const givenOn = /^\d{4}-\d{2}-\d{2}$/.test(text(body.given_on)) ? text(body.given_on) : dateOnly();
  if (!employeeId) return json({ error: "Pick the employee" }, 400);
  if (amount <= 0) return json({ error: "Enter the amount paid" }, 400);
  const plan = readAdvanceDeduct(body, givenOn);
  if (plan.deduct && plan.month && plan.year && await salaryIsPaid(db, employeeId, plan.month, plan.year)) {
    return json({ error: `${monthName(plan.month)} ${plan.year} salary is already paid. Pick a later month.` }, 400);
  }
  const res = await db.prepare(
    `INSERT INTO salary_advances (employee_id, amount, given_on, note, deduct, deduct_month, deduct_year, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(employeeId, amount, givenOn, text(body.note) || null, plan.deduct, plan.month, plan.year, actor.id).run();
  const employee = await db.prepare("SELECT user_id, full_name FROM employees WHERE id = ?").bind(employeeId).first<{ user_id: number; full_name: string }>();
  if (employee) {
    await notify(db, employee.user_id, "Advance recorded",
      `${money(amount)} advance paid on ${givenOn}.${plan.deduct ? ` It will be deducted from your ${monthName(plan.month!)} ${plan.year} salary.` : " It will not be deducted from your salary."}`);
  }
  await audit(db, actor, "Advance paid", "salary_advances", Number(res.meta.last_row_id), `${employee?.full_name ?? employeeId} ${amount}`);
  return json({ ok: true });
}

async function updateAdvance(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  const advance = await db.prepare("SELECT * FROM salary_advances WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!advance) return json({ error: "Advance not found" }, 404);
  const employeeId = Number(advance.employee_id);
  if (advance.deduct && await salaryIsPaid(db, employeeId, Number(advance.deduct_month), Number(advance.deduct_year))) {
    return json({ error: "Already deducted from a paid salary, so it can't be changed." }, 400);
  }
  const plan = readAdvanceDeduct(body, String(advance.given_on));
  if (plan.deduct && plan.month && plan.year && await salaryIsPaid(db, employeeId, plan.month, plan.year)) {
    return json({ error: `${monthName(plan.month)} ${plan.year} salary is already paid. Pick a later month.` }, 400);
  }
  await db.prepare("UPDATE salary_advances SET deduct = ?, deduct_month = ?, deduct_year = ?, note = COALESCE(?, note) WHERE id = ?")
    .bind(plan.deduct, plan.month, plan.year, body.note !== undefined ? (text(body.note) || null) : null, id).run();
  const employee = await db.prepare("SELECT user_id FROM employees WHERE id = ?").bind(employeeId).first<{ user_id: number }>();
  if (employee) {
    await notify(db, employee.user_id, "Advance updated",
      plan.deduct ? `Your ${money(Number(advance.amount))} advance will be deducted from your ${monthName(plan.month!)} ${plan.year} salary.` : `Your ${money(Number(advance.amount))} advance will not be deducted from your salary.`);
  }
  await audit(db, actor, "Advance changed", "salary_advances", id, plan.deduct ? `deduct ${plan.month}/${plan.year}` : "no deduction");
  return json({ ok: true });
}

async function deleteAdvance(db: D1Database, actor: AppUser, id: number) {
  const advance = await db.prepare("SELECT * FROM salary_advances WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!advance) return json({ error: "Advance not found" }, 404);
  if (advance.deduct && await salaryIsPaid(db, Number(advance.employee_id), Number(advance.deduct_month), Number(advance.deduct_year))) {
    return json({ error: "Already deducted from a paid salary, so it can't be removed." }, 400);
  }
  await db.prepare("DELETE FROM salary_advances WHERE id = ?").bind(id).run();
  await audit(db, actor, "Advance removed", "salary_advances", id, String(advance.amount));
  return json({ ok: true });
}

// A salary row as it stands now. Unpaid salaries are recalculated from
// attendance, so they always match the attendance record; paid ones stay frozen.
// The admin's adjustment is added on top of an unpaid one; a paid row's stored
// net already includes it (and may hold older hand-edited totals), so it is
// returned exactly as saved.
async function liveSalary(db: D1Database, row: Record<string, unknown>) {
  const adjustment = Number(row.adjustment) || 0;
  if (String(row.status) === "Done") return row;
  const advance = await advanceFor(db, Number(row.employee_id), Number(row.salary_month), Number(row.salary_year));
  const employee = await db.prepare(employeeSelect("WHERE e.id = ?")).bind(row.employee_id).first<Record<string, unknown>>();
  if (!employee) return row;
  const days = await monthDayBreakdown(db, employee, Number(row.salary_month), Number(row.salary_year));
  const totalDays = days.length;
  const gross = Number(employee.monthly_salary) || 0;
  const perDay = totalDays ? gross / totalDays : 0;
  const deductionDays = days.reduce((sum, d) => sum + d.factor, 0);
  const deductions = Math.round(perDay * deductionDays);
  return {
    ...row,
    gross_salary: gross,
    working_days: totalDays,
    paid_days: Math.round((totalDays - deductionDays) * 100) / 100,
    deductions,
    advance_deduction: advance,
    net_salary: Math.round(gross - deductions + adjustment - advance),
    present_days: days.filter((d) => d.status === "Present").length,
    half_days: days.filter((d) => d.factor === 0.5).length,
    absent_days: days.filter((d) => d.status === "Leave" || d.status === "Unpaid (admin)").length,
    live: true,
  };
}

// "I paid them in full": every day that would have cost money that month is
// marked Paid by the admin, so the salary, the payslip and the attendance
// calendar all agree — the employee sees those days as granted, not as cuts.
// Overrides written by "Pay in full" are tagged in their reason, so they can be
// told apart from days an admin set one at a time — and undone as a set.
const WAIVED_REASON = "Paid by admin (was %";
const HALVED_REASON = "Half day by admin (was %";

async function payInFull(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown> = {}) {
  // keepHalf: half days stay half (half pay); everything else is paid in full.
  const keepHalf = Boolean(body.keepHalf);
  const salary = await db.prepare("SELECT s.*, e.user_id FROM salaries s JOIN employees e ON e.id = s.employee_id WHERE s.id = ?").bind(id).first<Record<string, unknown>>();
  if (!salary) return json({ error: "Salary record not found" }, 404);
  const employee = await db.prepare(employeeSelect("WHERE e.id = ?")).bind(salary.employee_id).first<Record<string, unknown>>();
  if (!employee) return json({ error: "Employee not found" }, 404);
  const month = Number(salary.salary_month);
  const year = Number(salary.salary_year);
  const days = await monthDayBreakdown(db, employee, month, year);
  let granted = 0;
  for (const d of days) {
    if (d.factor <= 0 || d.status === "Not joined") continue;
    const half = keepHalf && d.factor === 0.5;
    await db.prepare(
      `INSERT INTO attendance_day_overrides (employee_id, day, day_type, reason, created_by) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(employee_id, day) DO UPDATE SET day_type = excluded.day_type, reason = excluded.reason, created_by = excluded.created_by`,
    ).bind(salary.employee_id, d.day, half ? "Half Day" : "Paid", half ? `Half day by admin (was ${d.status})` : `Paid by admin (was ${d.status})`, actor.id).run();
    granted += 1;
  }
  // Paid rows keep frozen figures, so bring those in line by hand.
  const gross = Number(salary.status === "Done" ? salary.gross_salary : employee.monthly_salary) || 0;
  const adjustment = Number(salary.adjustment) || 0;
  const notJoined = days.filter((d) => d.status === "Not joined").length;
  const halved = keepHalf ? days.filter((d) => d.factor === 0.5).length : 0;
  const perDay = days.length ? gross / days.length : 0;
  const deductions = Math.round(perDay * (notJoined + halved * 0.5));
  // A paid row's advance is already in its frozen figures; an unpaid one is looked up.
  const advance = salary.status === "Done" ? Number(salary.advance_deduction) || 0 : await advanceFor(db, Number(salary.employee_id), month, year);
  await db.prepare(
    "UPDATE salaries SET paid_days = ?, deductions = ?, advance_deduction = ?, net_salary = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
  ).bind(days.length - notJoined - halved * 0.5, deductions, advance, Math.round(gross - deductions + adjustment - advance), id).run();
  if (granted) {
    await notify(db, Number(salary.user_id), "Salary paid in full",
      `Your ${monthName(month)} ${year} salary is paid in full; ${granted} day${granted === 1 ? "" : "s"} are marked as paid by admin.`);
  }
  await audit(db, actor, keepHalf ? "Salary paid in full (half days kept)" : "Salary paid in full", "salaries", id, `${granted} day(s) granted`);
  return json({ ok: true, granted });
}

// Takes back "Pay in full": the days it granted go back to what attendance
// says. Days the admin set one at a time are left alone. A paid month is
// frozen, so it has to be marked unpaid first.
async function undoPayInFull(db: D1Database, actor: AppUser, id: number) {
  const salary = await db.prepare("SELECT s.*, e.user_id FROM salaries s JOIN employees e ON e.id = s.employee_id WHERE s.id = ?").bind(id).first<Record<string, unknown>>();
  if (!salary) return json({ error: "Salary record not found" }, 404);
  if (salary.status === "Done") return json({ error: "This salary is marked paid. Mark it unpaid first, then undo." }, 400);
  const month = Number(salary.salary_month), year = Number(salary.salary_year);
  const first = `${year}-${pad(month)}-01`, last = `${year}-${pad(month)}-${pad(daysInMonthCount(year, month))}`;
  const res = await db.prepare(
    `DELETE FROM attendance_day_overrides WHERE employee_id = ? AND day BETWEEN ? AND ? AND (reason LIKE ? OR reason LIKE ?)`,
  ).bind(salary.employee_id, first, last, WAIVED_REASON, HALVED_REASON).run();
  const removed = Number(res.meta.changes) || 0;
  if (removed) {
    await notify(db, Number(salary.user_id), "Salary recalculated",
      `Your ${monthName(month)} ${year} salary is back to being worked out from attendance.`);
  }
  await audit(db, actor, "Pay in full undone", "salaries", id, `${removed} day(s) back to attendance`);
  return json({ ok: true, removed });
}

async function generatePayroll(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  await settleMissedCheckouts(db);
  const month = number(body.month);
  const year = number(body.year);
  const settings = await companySettings(db);
  const employees = await db.prepare(employeeSelect("WHERE e.employment_status = 'Active' ORDER BY e.full_name")).all<Record<string, number | string>>();
  for (const employee of employees.results) {
    const employeeId = Number(employee.id);
    // Classify every calendar day, then deduct against a per-calendar-day rate.
    const days = await monthDayBreakdown(db, employee, month, year);
    const workingDays = days.length; // total days in month (Sundays included)
    const gross = Number(employee.monthly_salary);
    const perDay = workingDays ? gross / workingDays : 0;
    const deductionDays = days.reduce((sum, d) => sum + d.factor, 0);
    const paidLeaveDays = days.filter((d) => d.status === "Paid leave").length;
    const unpaidLeaveDays = days.filter((d) => d.status === "Unpaid leave").length;
    const absentDays = days.filter((d) => d.factor === 1 && d.status !== "Unpaid leave").length
      + days.filter((d) => d.factor === 0.5).length * 0.5;
    const deductions = Math.round(perDay * deductionDays);
    const paidDays = Math.round((workingDays - deductionDays) * 100) / 100;
    const advance = await advanceFor(db, employeeId, month, year);
    const result = await db.prepare(
      `INSERT INTO salaries (employee_id, salary_month, salary_year, working_days, paid_days, paid_leave_days, unpaid_leave_days, absent_days, gross_salary, deductions, advance_deduction, net_salary, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
       ON CONFLICT(employee_id, salary_month, salary_year) DO UPDATE SET working_days = excluded.working_days, paid_days = excluded.paid_days,
       paid_leave_days = excluded.paid_leave_days, unpaid_leave_days = excluded.unpaid_leave_days, absent_days = excluded.absent_days,
       gross_salary = excluded.gross_salary, deductions = excluded.deductions, advance_deduction = excluded.advance_deduction,
       net_salary = excluded.gross_salary - excluded.deductions + salaries.adjustment - excluded.advance_deduction, updated_at = CURRENT_TIMESTAMP
       WHERE salaries.status != 'Done'`,
    ).bind(employeeId, month, year, workingDays, paidDays, paidLeaveDays, unpaidLeaveDays, absentDays, gross, deductions, advance, gross - deductions - advance).run();
    const salary = await db.prepare("SELECT * FROM salaries WHERE employee_id = ? AND salary_month = ? AND salary_year = ?").bind(employeeId, month, year).first<Record<string, unknown>>();
    if (salary) await upsertSlip(db, salary, employee, settings);
    await notify(db, Number(employee.user_id), "Salary slip generated", `Salary slip for ${monthName(month)} ${year} is ready.`);
    await audit(db, actor, "Salary generated", "salaries", Number(result.meta.last_row_id || salary?.id), `${employee.full_name}`);
  }
  return json({ ok: true });
}

async function updateSalary(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  // UI uses Paid/Unpaid; the column stores Done/Pending.
  const raw = text(body.status);
  const status = raw === "Paid" ? "Done" : (raw === "Unpaid" || raw === "Generated") ? "Pending" : raw;
  if (status && !["Pending", "Done"].includes(status)) return json({ error: "Invalid salary status" }, 400);

  const existing = await db.prepare("SELECT s.*, e.user_id, e.id AS employee_id FROM salaries s JOIN employees e ON e.id = s.employee_id WHERE s.id = ?").bind(id).first<Record<string, unknown>>();
  if (!existing) return json({ error: "Salary record not found" }, 404);

  // Editing the pay: an adjustment on top of what attendance works out. The
  // current figures are written back with it, so the row, the payslip and the
  // employee's view all show the same amount.
  if (body.adjustment !== undefined) {
    const adjustment = Math.round(Number(body.adjustment) || 0);
    const note = text(body.adjustment_note) || null;
    if (adjustment && !note) return json({ error: "Add a reason — the employee sees it on their payslip" }, 400);
    // A paid row keeps its saved figures; only the change in adjustment moves its net.
    const current = String(existing.status) === "Done"
      ? { ...existing, net_salary: Math.round(Number(existing.net_salary) - (Number(existing.adjustment) || 0) + adjustment) }
      : await liveSalary(db, { ...existing, adjustment });
    await db.prepare(
      `UPDATE salaries SET adjustment = ?, adjustment_note = ?, gross_salary = ?, working_days = ?, paid_days = ?,
         deductions = ?, advance_deduction = ?, net_salary = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    ).bind(adjustment, adjustment ? note : null, current.gross_salary, current.working_days, current.paid_days,
      current.deductions, Number(current.advance_deduction) || 0, current.net_salary, id).run();
    const period = `${monthName(Number(existing.salary_month))} ${existing.salary_year}`;
    await notify(db, Number(existing.user_id), "Salary updated",
      adjustment ? `Your ${period} salary was ${adjustment > 0 ? "increased" : "reduced"} by ${money(Math.abs(adjustment))}: ${note}` : `The adjustment on your ${period} salary was removed.`);
    await audit(db, actor, "Salary adjusted", "salaries", id, `${adjustment} ${note ?? ""}`.trim());
    return json({ ok: true, net_salary: current.net_salary });
  }

  // Marking paid freezes what the screen showed at that moment — the live
  // attendance figures, adjustment and advance — not whatever was stored when
  // the month was first prepared.
  if (status === "Done" && String(existing.status) !== "Done") {
    const live = await liveSalary(db, existing);
    await db.prepare(
      `UPDATE salaries SET gross_salary = ?, working_days = ?, paid_days = ?, deductions = ?, advance_deduction = ?, net_salary = ?
       WHERE id = ?`,
    ).bind(live.gross_salary, live.working_days, live.paid_days, live.deductions, Number(live.advance_deduction) || 0, live.net_salary, id).run();
    Object.assign(existing, live);
  }

  const newStatus = status || String(existing.status);
  const workingDays = body.working_days !== undefined ? Number(body.working_days) : Number(existing.working_days);
  const paidDays = body.paid_days !== undefined ? Number(body.paid_days) : Number(existing.paid_days);
  const grossSalary = body.gross_salary !== undefined ? Number(body.gross_salary) : Number(existing.gross_salary);
  const deductions = body.deductions !== undefined ? Number(body.deductions) : Number(existing.deductions);
  const netSalary = body.net_salary !== undefined ? Number(body.net_salary) : Number(existing.net_salary);
  // payment_proof: undefined = keep as-is; "" or null = clear it; a data URL = set it.
  const proofProvided = body.payment_proof !== undefined;
  const proofValue = proofProvided ? (String(body.payment_proof || "") || null) : null;

  await db.prepare(
    `UPDATE salaries SET status = ?, working_days = ?, paid_days = ?, gross_salary = ?, deductions = ?, net_salary = ?, ${proofProvided ? "payment_proof = ?," : ""} updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
  ).bind(...(proofProvided
    ? [newStatus, workingDays, paidDays, grossSalary, deductions, netSalary, proofValue, id]
    : [newStatus, workingDays, paidDays, grossSalary, deductions, netSalary, id])).run();

  const updatedSalary = await db.prepare("SELECT * FROM salaries WHERE id = ?").bind(id).first<Record<string, unknown>>();
  const employee = await db.prepare(employeeSelect("WHERE e.id = ?")).bind(existing.employee_id).first<Record<string, unknown>>();
  const settings = await companySettings(db);

  // Regenerate the cached payslip so it reflects the updated amounts.
  if (updatedSalary && employee) {
    await upsertSlip(db, updatedSalary, employee, settings);
  }

  if (status && status !== existing.status) {
    const label = status === "Done" ? "paid" : "unpaid";
    await notify(db, Number(existing.user_id), `Salary marked ${label}`, label === "paid" ? "Your salary is marked paid — your payslip is available." : "Your salary status is now unpaid.");
  }
  await audit(db, actor, "Salary updated", "salaries", id, "");
  return json({ ok: true });
}

async function holidayList(db: D1Database) {
  const rows = await db.prepare("SELECT id, name, holiday_date, description FROM holidays ORDER BY holiday_date").all();
  return json({ holidays: rows.results });
}

async function saveHoliday(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  const name = text(body.name);
  const holidayDate = text(body.holiday_date);
  if (!name || !holidayDate) return json({ error: "Holiday name and date are required" }, 400);
  const result = await db.prepare(
    `INSERT INTO holidays (name, holiday_date, description) VALUES (?, ?, ?)
     ON CONFLICT(holiday_date) DO UPDATE SET name = excluded.name, description = excluded.description`,
  ).bind(name, holidayDate, text(body.description)).run();
  await audit(db, actor, "Holiday saved", "holidays", result.meta.last_row_id, name);
  return json({ ok: true });
}

async function updateHoliday(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  const name = text(body.name);
  const holidayDate = text(body.holiday_date);
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(holidayDate)) return json({ error: "Holiday name and date are required" }, 400);
  const clash = await db.prepare("SELECT name FROM holidays WHERE holiday_date = ? AND id != ?").bind(holidayDate, id).first<{ name: string }>();
  if (clash) return json({ error: `${holidayDate} is already ${clash.name}` }, 400);
  await db.prepare("UPDATE holidays SET name = ?, holiday_date = ?, description = ? WHERE id = ?")
    .bind(name, holidayDate, text(body.description) || null, id).run();
  await audit(db, actor, "Holiday edited", "holidays", id, `${holidayDate} ${name}`);
  return json({ ok: true });
}

async function deleteHoliday(db: D1Database, actor: AppUser, id: number) {
  await db.prepare("DELETE FROM holidays WHERE id = ?").bind(id).run();
  await audit(db, actor, "Holiday deleted", "holidays", id, "");
  return json({ ok: true });
}

async function saveSettings(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  if (!text(body.company_name)) return json({ error: "Company name is required" }, 400);
  await db.prepare(
    `UPDATE company_settings SET company_name = ?, company_logo_url = ?, company_address = ?, working_days = ?, office_start_time = ?,
      office_end_time = ?, late_mark_time = ?, half_day_min_hours = ?, shift_min_hours = ?, deduct_absent_days = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1`,
  ).bind(
    text(body.company_name),
    text(body.company_logo_url),
    text(body.company_address),
    text(body.working_days) || "Mon,Tue,Wed,Thu,Fri",
    text(body.office_start_time) || "09:30",
    text(body.office_end_time) || "18:30",
    text(body.late_mark_time) || "10:00",
    number(body.half_day_min_hours) || 4,
    number(body.shift_min_hours) || 8,
    number(body.deduct_absent_days) ? 1 : 0,
  ).run();
  await audit(db, actor, "Settings updated", "company_settings", 1, text(body.company_name));
  return json({ settings: await companySettings(db) });
}

async function auditLogs(db: D1Database) {
  const rows = await db.prepare(
    `SELECT a.*, u.email AS actor_email
     FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
     ORDER BY a.created_at DESC LIMIT 100`,
  ).all();
  return json({ logs: rows.results });
}

async function notificationsList(db: D1Database, user: AppUser) {
  const [rows, unread] = await Promise.all([
    db.prepare("SELECT id, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30").bind(user.id).all(),
    scalar(db, "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", user.id),
  ]);
  return json({ notifications: rows.results, unread });
}

async function markNotificationsRead(db: D1Database, user: AppUser) {
  await db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0").bind(user.id).run();
  return json({ ok: true });
}

// Date arithmetic on plain YYYY-MM-DD strings, in UTC so no timezone can shift a day.
function addDaysYmd(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}


async function reportsMeta(db: D1Database) {
  const [employees, departments] = await Promise.all([
    db.prepare(employeeSelect(everyoneOrder)).all(),
    db.prepare("SELECT id, name FROM departments ORDER BY name").all(),
  ]);
  return json({ employees: employees.results, departments: departments.results });
}

// Everything the Reports screen draws, in one round trip. Only fetched when
// someone opens the screen, so it can afford to do real work.
async function reportsSummary(db: D1Database, url: URL) {
  const start = url.searchParams.get("start") || dateOnly().slice(0, 8) + "01";
  const end = url.searchParams.get("end") || dateOnly();
  const employeeId = url.searchParams.get("employeeId");
  const departmentId = url.searchParams.get("departmentId");

  const scope: string[] = [];
  const scopeArgs: unknown[] = [];
  if (employeeId) { scope.push("e.id = ?"); scopeArgs.push(employeeId); }
  else scope.push("e.employment_status = 'Active'");
  if (departmentId) { scope.push("e.department_id = ?"); scopeArgs.push(departmentId); }
  const andScope = scope.length ? ` AND ${scope.join(" AND ")}` : "";

  const [byStatus, daily, byEmployee, leaveByType, payroll, headcount] = await Promise.all([
    db.prepare(
      `SELECT a.status, COUNT(*) AS count FROM attendance a JOIN employees e ON e.id = a.employee_id
       WHERE a.attendance_date BETWEEN ? AND ?${andScope} GROUP BY a.status`,
    ).bind(start, end, ...scopeArgs).all(),

    db.prepare(
      `SELECT a.attendance_date AS day,
         SUM(CASE WHEN a.status IN ('Present','Late') THEN 1 ELSE 0 END) AS present,
         SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late,
         COUNT(*) AS marked
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       WHERE a.attendance_date BETWEEN ? AND ?${andScope}
       GROUP BY a.attendance_date ORDER BY a.attendance_date`,
    ).bind(start, end, ...scopeArgs).all(),

    db.prepare(
      `SELECT e.full_name AS name, e.employee_code AS code,
         SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present,
         SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late,
         SUM(CASE WHEN a.status = 'Half Day' THEN 1 ELSE 0 END) AS half,
         SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
         SUM(CASE WHEN a.status = 'On Leave' THEN 1 ELSE 0 END) AS leave_days,
         COUNT(*) AS marked
       FROM employees e LEFT JOIN attendance a
         ON a.employee_id = e.id AND a.attendance_date BETWEEN ? AND ?
       WHERE 1 = 1${andScope}
       GROUP BY e.id ORDER BY e.full_name`,
    ).bind(start, end, ...scopeArgs).all(),

    db.prepare(
      `SELECT lt.name AS type, COUNT(*) AS requests, COALESCE(SUM(l.days), 0) AS days
       FROM leave_requests l JOIN employees e ON e.id = l.employee_id
       LEFT JOIN leave_types lt ON lt.id = l.leave_type_id
       WHERE l.start_date <= ? AND l.end_date >= ? AND l.status = 'Approved'${andScope}
       GROUP BY lt.name ORDER BY days DESC`,
    ).bind(end, start, ...scopeArgs).all(),

    db.prepare(
      `SELECT s.salary_year AS year, s.salary_month AS month,
         COALESCE(SUM(s.gross_salary), 0) AS gross,
         COALESCE(SUM(s.deductions), 0) AS deductions,
         COALESCE(SUM(s.net_salary), 0) AS net,
         SUM(CASE WHEN s.status = 'Done' THEN s.net_salary ELSE 0 END) AS paid
       FROM salaries s JOIN employees e ON e.id = s.employee_id
       WHERE 1 = 1${andScope}
       GROUP BY s.salary_year, s.salary_month
       ORDER BY s.salary_year DESC, s.salary_month DESC LIMIT 6`,
    ).bind(...scopeArgs).all(),

    db.prepare(`SELECT COUNT(*) AS n FROM employees e WHERE 1 = 1${andScope}`)
      .bind(...scopeArgs).first<{ n: number }>(),
  ]);

  return json({
    range: { start, end },
    headcount: Number(headcount?.n ?? 0),
    attendanceByStatus: byStatus.results,
    daily: daily.results,
    byEmployee: byEmployee.results,
    leaveByType: leaveByType.results,
    payroll: payroll.results.reverse(),
  });
}

async function leaveCsv(db: D1Database, url: URL) {
  const start = url.searchParams.get("start") || "1900-01-01";
  const end = url.searchParams.get("end") || "2999-12-31";
  const { where, params } = reportFilters("lr.start_date BETWEEN ? AND ?", [start, end], url);
  const rows = await db.prepare(
    `SELECT e.full_name, e.employee_code, d.name AS department_name, lt.name AS leave_type, lr.start_date, lr.end_date, lr.days, lr.status, lr.reason, lr.admin_note
     FROM leave_requests lr JOIN employees e ON e.id = lr.employee_id
     LEFT JOIN departments d ON d.id = e.department_id JOIN leave_types lt ON lt.id = lr.leave_type_id
     WHERE ${where} ORDER BY lr.start_date DESC, e.full_name`,
  ).bind(...params).all<Record<string, unknown>>();
  const header = ["Employee", "Employee ID", "Department", "Leave type", "Start", "End", "Days", "Status", "Reason", "Admin note"];
  const lines = rows.results.map((row) => [row.full_name, row.employee_code, row.department_name, row.leave_type, row.start_date, row.end_date, row.days, row.status, row.reason, row.admin_note].map(csvCell).join(","));
  return csv("leave-report.csv", header, lines);
}

async function salaryCsv(db: D1Database, url: URL) {
  const month = Number(url.searchParams.get("month"));
  const year = Number(url.searchParams.get("year"));
  const { where, params } = reportFilters("s.salary_month = ? AND s.salary_year = ?", [month, year], url);
  const rows = await db.prepare(
    `SELECT e.full_name, e.employee_code, d.name AS department_name, s.working_days, s.paid_days, s.paid_leave_days, s.unpaid_leave_days,
      s.absent_days, s.gross_salary, s.deductions, s.net_salary, s.status
     FROM salaries s JOIN employees e ON e.id = s.employee_id
     LEFT JOIN departments d ON d.id = e.department_id
     WHERE ${where} ORDER BY e.full_name`,
  ).bind(...params).all<Record<string, unknown>>();
  const header = ["Employee", "Employee ID", "Department", "Working days", "Paid days", "Paid leave", "Unpaid leave", "Absent", "Gross", "Deductions", "Net", "Status"];
  const lines = rows.results.map((row) => [row.full_name, row.employee_code, row.department_name, row.working_days, row.paid_days, row.paid_leave_days, row.unpaid_leave_days, row.absent_days, row.gross_salary, row.deductions, row.net_salary, row.status].map(csvCell).join(","));
  return csv("salary-report.csv", header, lines);
}

function reportFilters(base: string, baseParams: unknown[], url: URL) {
  const params = [...baseParams];
  let where = base;
  const employeeId = url.searchParams.get("employeeId");
  const departmentId = url.searchParams.get("departmentId");
  if (employeeId) {
    where += " AND e.id = ?";
    params.push(employeeId);
  }
  if (departmentId) {
    where += " AND e.department_id = ?";
    params.push(departmentId);
  }
  return { where, params };
}

function csv(filename: string, header: string[], lines: string[]) {
  return new Response([header.join(","), ...lines].join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename=${filename}` } });
}

async function salarySlip(db: D1Database, user: AppUser, salaryId: number) {
  const salary = await db.prepare(
    `SELECT s.*, e.full_name, e.employee_code, e.monthly_salary, d.name AS department_name, des.name AS designation_name
     FROM salaries s JOIN employees e ON e.id = s.employee_id
     LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN designations des ON des.id = e.designation_id
     WHERE s.id = ?`,
  ).bind(salaryId).first<Record<string, unknown>>();
  if (!salary) return json({ error: "Salary not found" }, 404);
  if (user.role === "Employee" && Number(salary.employee_id) !== user.employeeId) return json({ error: "Not allowed" }, 403);
  // Rendered from the same live figures the payroll screen shows.
  const settings = await companySettings(db);
  const slipHtml = slipTemplate(await liveSalary(db, salary), salary, settings);
  await db.prepare("INSERT OR REPLACE INTO salary_slips (salary_id, slip_html, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)").bind(salaryId, slipHtml).run();
  return html(slipHtml);
}

async function employeeForUser(db: D1Database, user: AppUser) {
  if (!user.employeeId) throw new Error("Employee profile not found");
  const employee = await db.prepare(employeeSelect("WHERE e.id = ?")).bind(user.employeeId).first();
  if (!employee) throw new Error("Employee profile not found");
  return employee as Record<string, string | number>;
}

// Active people first, then former ones — for pickers that must offer both.
const everyoneOrder = "ORDER BY (e.employment_status = 'Active') DESC, e.full_name";

function employeeSelect(suffix: string) {
  return `SELECT e.*, d.name AS department_name, des.name AS designation_name
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN designations des ON des.id = e.designation_id
    ${suffix}`;
}

async function companySettings(db: D1Database) {
  const settings = await db.prepare("SELECT * FROM company_settings WHERE id = 1").first<Record<string, string | number>>();
  if (!settings) throw new Error("Company settings are missing");
  return settings as Record<string, string> & { half_day_min_hours: number; deduct_absent_days: number; shift_min_hours: number };
}

async function upsertSlip(db: D1Database, salary: Record<string, unknown>, employee: Record<string, unknown>, settings: Record<string, unknown>) {
  const slipHtml = slipTemplate(salary, employee, settings);
  await db.prepare(
    `INSERT INTO salary_slips (salary_id, slip_html) VALUES (?, ?)
     ON CONFLICT(salary_id) DO UPDATE SET slip_html = excluded.slip_html, updated_at = CURRENT_TIMESTAMP`,
  ).bind(salary.id, slipHtml).run();
}

function slipTemplate(salary: Record<string, unknown>, employee: Record<string, unknown>, settings: Record<string, unknown>) {
  const month = monthName(Number(salary.salary_month));
  const year = salary.salary_year;
  const rows = [
    ["Employee name", employee.full_name],
    ["Employee ID", employee.employee_code],
    ["Department", employee.department_name || "-"],
    ["Designation", employee.designation_name || "-"],
    ["Month", `${month} ${year}`],
    ["Monthly salary", money(Number(salary.gross_salary))],
    ["Total working days", salary.working_days],
    ["Paid days", salary.paid_days],
    ["Paid leave days", salary.paid_leave_days],
    ["Unpaid leave days", salary.unpaid_leave_days],
    ["Absent days", salary.absent_days],
    ["Gross salary", money(Number(salary.gross_salary))],
    ["Deductions", money(Number(salary.deductions))],
    ...(Number(salary.advance_deduction) ? [["Advance recovered", `−${money(Number(salary.advance_deduction))}`]] : []),
    ...(Number(salary.adjustment) ? [
      [Number(salary.adjustment) > 0 ? "Addition" : "Further deduction", `${Number(salary.adjustment) > 0 ? "+" : "−"}${money(Math.abs(Number(salary.adjustment)))}`],
      ["Reason", salary.adjustment_note || "-"],
    ] : []),
    ["Net payable salary", money(Number(salary.net_salary))],
    ["Salary status", salary.status],
    ["Generated date", dateOnly()],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>Salary Slip</title><style>
    body{font-family:Inter,Arial,sans-serif;color:#172033;margin:0;background:#f7fafc}.sheet{max-width:820px;margin:24px auto;background:white;border:1px solid #dbe4ef;padding:32px}
    h1{margin:0;font-size:28px}.muted{color:#64748b}.top{display:flex;justify-content:space-between;gap:24px;border-bottom:1px solid #dbe4ef;padding-bottom:20px;margin-bottom:20px}
    table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #e8eef5;padding:12px}.label{font-weight:700;color:#475569}.net{font-size:22px;font-weight:800;color:#1677c8}
    @media print{body{background:white}.sheet{border:0;margin:0;max-width:none}}</style></head><body><main class="sheet">
    <div class="top"><div><h1>${escapeHtml(String(settings.company_name))}</h1><p class="muted">${escapeHtml(String(settings.company_address || ""))}</p></div><div><strong>Salary Slip</strong><p class="muted">${month} ${year}</p></div></div>
    <table>${rows.map(([label, value]) => `<tr><td class="label">${escapeHtml(String(label))}</td><td${label === "Net payable salary" ? ' class="net"' : ""}>${escapeHtml(String(value ?? "-"))}</td></tr>`).join("")}</table>
    <p class="muted">This slip is generated dynamically from Fast HRMS payroll data.</p></main><script>window.print()</script></body></html>`;
}

// ---- Salary day engine ----
// Every calendar day of the month is classified and given a deduction factor:
//   0   = fully paid day
//   0.5 = half day  (worked >= half-day hours but < full shift, or no check-in)
//   1   = full-day deduction (worked < half-day hours, unpaid leave, before joining)
// Per-day rate = monthly salary / total days in the month (Sundays included and paid).
type DayFactor = { day: string; status: string; factor: number; hours: number; check_in?: string | null; check_out?: string | null; note?: string };

function daysInMonthCount(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Shift rules for an employee: department overrides win, else company defaults.
async function effectiveShift(db: D1Database, employee: Record<string, unknown>) {
  const settings = await companySettings(db);
  let dept: Record<string, unknown> | null = null;
  if (employee.department_id) {
    dept = await db.prepare("SELECT shift_min_hours, half_day_min_hours, late_mark_time FROM departments WHERE id = ?").bind(employee.department_id).first();
  }
  return {
    shift_min_hours: Number(dept?.shift_min_hours ?? settings.shift_min_hours) || 8,
    half_day_min_hours: Number(dept?.half_day_min_hours ?? settings.half_day_min_hours) || 4,
    late_mark_time: String(dept?.late_mark_time ?? settings.late_mark_time),
  };
}

async function monthDayBreakdown(db: D1Database, employee: Record<string, unknown>, month: number, year: number): Promise<DayFactor[]> {
  const employeeId = Number(employee.id);
  const total = daysInMonthCount(year, month);
  const first = `${year}-${pad(month)}-01`;
  const last = `${year}-${pad(month)}-${pad(total)}`;
  const shift = await effectiveShift(db, employee);
  const fullHours = Number(shift.shift_min_hours) || 8;
  const halfHours = Number(shift.half_day_min_hours) || 4;

  const [attRows, holidayRows, leaveRows, overrideRows] = await Promise.all([
    db.prepare("SELECT * FROM attendance WHERE employee_id = ? AND attendance_date BETWEEN ? AND ?").bind(employeeId, first, last).all<Record<string, unknown>>(),
    db.prepare("SELECT holiday_date, name FROM holidays WHERE holiday_date BETWEEN ? AND ?").bind(first, last).all<{ holiday_date: string; name: string }>(),
    db.prepare(
      `SELECT lr.start_date, lr.end_date, lr.day_breakdown, lt.is_paid, lt.name
       FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ? AND lr.status = 'Approved' AND lr.end_date >= ? AND lr.start_date <= ?`,
    ).bind(employeeId, first, last).all<{ start_date: string; end_date: string; day_breakdown: string | null; is_paid: number; name: string }>(),
    db.prepare("SELECT day, day_type, reason FROM attendance_day_overrides WHERE employee_id = ? AND day BETWEEN ? AND ?").bind(employeeId, first, last).all<{ day: string; day_type: string; reason: string }>(),
  ]);

  const attByDay = new Map<string, Record<string, unknown>>();
  for (const a of attRows.results) attByDay.set(String(a.attendance_date), a);
  const holidayByDay = new Map(holidayRows.results.map((h) => [h.holiday_date, h.name]));
  const overrideByDay = new Map(overrideRows.results.map((o) => [o.day, o]));
  const joining = text(employee.joining_date);
  // Approved leave by day: which type, and whether the whole day or half.
  const leaveByDay = new Map<string, { is_paid: number; name: string; portion: "full" | "half" }>();
  for (const l of leaveRows.results) {
    for (const d of leaveDaysOf(l)) leaveByDay.set(d.day, { is_paid: l.is_paid, name: l.name, portion: d.portion });
  }

  // Every break of the month in one read, rather than one read per day.
  const breakRows = await db.prepare(
    `SELECT b.attendance_id, b.break_start, b.break_end FROM attendance_breaks b
     JOIN attendance a ON a.id = b.attendance_id
     WHERE a.employee_id = ? AND a.attendance_date BETWEEN ? AND ?`,
  ).bind(employeeId, first, last).all<{ attendance_id: number; break_start: string; break_end: string | null }>();
  const breakHoursById = new Map<number, number>();
  for (const b of breakRows.results) {
    if (!b.break_end) continue;
    breakHoursById.set(b.attendance_id, (breakHoursById.get(b.attendance_id) ?? 0) + hoursBetween(b.break_start, b.break_end));
  }
  const today = dateOnly();

  // Worked hours for a day = (out - in) - all breaks, falling back to stored total_hours.
  async function workedHoursFor(att: Record<string, unknown> | undefined) {
    if (!att) return 0;
    const ci = text(att.check_in);
    const co = text(att.check_out);
    if (!ci || !co) return Number(att.total_hours) || 0;
    const breakH = breakHoursById.has(Number(att.id))
      ? breakHoursById.get(Number(att.id)) ?? 0
      : (att.break_start && att.break_end ? hoursBetween(String(att.break_start), String(att.break_end)) : 0);
    return Math.max(0, hoursBetween(ci, co) - breakH);
  }

  const out: DayFactor[] = [];
  for (let d = 1; d <= total; d += 1) {
    const day = `${year}-${pad(month)}-${pad(d)}`;
    const att = attByDay.get(day);
    const hours = await workedHoursFor(att);
    const base = { day, hours, check_in: (att?.check_in as string) ?? null, check_out: (att?.check_out as string) ?? null };

    // 1. Admin override always wins.
    const ov = overrideByDay.get(day);
    if (ov) {
      const factor = ov.day_type === "Paid" ? 0 : ov.day_type === "Half Day" ? 0.5 : 1;
      out.push({ ...base, status: ov.day_type === "Paid" ? "Paid by admin" : ov.day_type === "Unpaid" ? "Unpaid (admin)" : "Half day (admin)", factor, note: ov.reason || "Set by admin" });
      continue;
    }
    // 2. Before joining date — not payable (salary is pro-rated).
    if (joining && day < joining) {
      out.push({ ...base, status: "Not joined", factor: 1, note: "Before joining date" });
      continue;
    }
    // 3. Sunday — always a paid weekly off (admin can still override it above).
    if (new Date(day + "T00:00:00Z").getUTCDay() === 0) {
      out.push({ ...base, status: "Sunday", factor: 0, note: "Weekly off (paid)" });
      continue;
    }
    // 4. Company holiday — paid.
    const holiday = holidayByDay.get(day);
    if (holiday) {
      out.push({ ...base, status: "Holiday", factor: 0, note: holiday });
      continue;
    }
    // 4. Approved leave — paid types free, unpaid types cost a full day.
    const leave = leaveByDay.get(day);
    if (leave && leave.portion === "full") {
      out.push({ ...base, status: leave.is_paid ? "Paid leave" : "Unpaid leave", factor: leave.is_paid ? 0 : 1, note: leave.name });
      continue;
    }
    // Half-day leave: the leave covers one half, and the other half still has
    // to be worked (the half-day hours). Days not over yet assume it will be.
    if (leave && leave.portion === "half") {
      const pending = day > today || (day === today && !att?.check_out);
      const workedOtherHalf = pending || (!Number(att?.missed_checkout) && hours >= halfHours);
      const leaveCost = leave.is_paid ? 0 : 0.5;
      out.push({
        ...base,
        status: leave.is_paid ? "Half day leave" : "Half day unpaid leave",
        factor: leaveCost + (workedOtherHalf ? 0 : 0.5),
        note: `${leave.name} (half day)${workedOtherHalf ? "" : ` — other half not worked (needs ${halfHours}h)`}`,
      });
      continue;
    }
    // 5. Checked in but never checked out — counted as leave (unpaid).
    if (Number(att?.missed_checkout)) {
      out.push({ ...base, status: "Leave", factor: 1, note: "Did not check out — counted as leave" });
      continue;
    }
    // 6. Days still to come, and today until it is finished, cost nothing yet.
    if (day > today) {
      out.push({ ...base, status: "Upcoming", factor: 0 });
      continue;
    }
    if (day === today && (!att?.check_in || !att?.check_out)) {
      out.push({ ...base, status: att?.check_in ? "Working" : "Today", factor: 0 });
      continue;
    }
    // 7. Attendance: no check-in is a leave; otherwise the hours decide —
    // full day at the full-day hours, half day at the half-day hours, and
    // anything shorter is a leave.
    const worked = `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m`;
    if (!att?.check_in) {
      out.push({ ...base, status: "Leave", factor: 1, note: "No check-in" });
    } else if (hours >= fullHours) {
      out.push({ ...base, status: String(att.status) === "Late" ? "Late" : "Present", factor: 0, note: `Worked ${worked}` });
    } else if (hours >= halfHours) {
      out.push({ ...base, status: "Half day", factor: 0.5, note: `Worked ${worked} — needs ${fullHours}h for a full day` });
    } else {
      out.push({ ...base, status: "Leave", factor: 1, note: `Worked ${worked} — needs ${halfHours}h for a half day` });
    }
  }
  return out;
}

async function monthGrid(db: D1Database, user: AppUser, url: URL) {
  await settleMissedCheckouts(db);
  const month = Number(url.searchParams.get("month")) || Number(dateOnly().slice(5, 7));
  const year = Number(url.searchParams.get("year")) || Number(dateOnly().slice(0, 4));
  const employeeId = user.role === "Employee" ? user.employeeId : Number(url.searchParams.get("employeeId"));
  if (!employeeId) return json({ error: "Choose an employee" }, 400);
  const employee = await db.prepare(employeeSelect("WHERE e.id = ?")).bind(employeeId).first<Record<string, unknown>>();
  if (!employee) return json({ error: "Employee not found" }, 404);

  const days = await monthDayBreakdown(db, employee, month, year);
  const totalDays = days.length;
  const gross = Number(employee.monthly_salary) || 0;
  const perDay = totalDays ? gross / totalDays : 0;
  const deductionDays = days.reduce((sum, d) => sum + d.factor, 0);
  const employees = user.role === "Superadmin"
    ? (await db.prepare(employeeSelect(everyoneOrder)).all()).results
    : undefined;
  const salaryRow = await db.prepare("SELECT adjustment, adjustment_note FROM salaries WHERE employee_id = ? AND salary_month = ? AND salary_year = ?")
    .bind(employeeId, month, year).first<{ adjustment: number; adjustment_note: string | null }>();
  const adjustment = Number(salaryRow?.adjustment) || 0;
  const advance = await advanceFor(db, Number(employeeId), month, year);

  // Employees may see their own breakdown (it is shown in their Payroll section).
  return json({
    month, year,
    employee: { id: employee.id, full_name: employee.full_name, joining_date: employee.joining_date, monthly_salary: gross },
    days: days.map((d) => ({ ...d, amount: Math.round(perDay * (1 - d.factor) * 100) / 100 })),
    summary: {
      totalDays,
      perDay: Math.round(perDay * 100) / 100,
      deductionDays,
      paidDays: Math.round((totalDays - deductionDays) * 100) / 100,
      gross,
      deductions: Math.round(perDay * deductionDays),
      adjustment,
      adjustment_note: salaryRow?.adjustment_note ?? null,
      advance,
      net: Math.round(gross - Math.round(perDay * deductionDays) + adjustment - advance),
    },
    employees,
  });
}

async function saveDayOverride(db: D1Database, actor: AppUser, body: Record<string, unknown>) {
  const employeeId = number(body.employee_id);
  const day = text(body.day);
  const dayType = text(body.day_type);
  if (!employeeId || !day) return json({ error: "Employee and day are required" }, 400);
  if (dayType === "Auto" || !dayType) {
    await db.prepare("DELETE FROM attendance_day_overrides WHERE employee_id = ? AND day = ?").bind(employeeId, day).run();
    await audit(db, actor, "Day override cleared", "attendance_day_overrides", employeeId, day);
    return json({ ok: true });
  }
  if (!["Paid", "Half Day", "Unpaid"].includes(dayType)) return json({ error: "Invalid day type" }, 400);
  await db.prepare(
    `INSERT INTO attendance_day_overrides (employee_id, day, day_type, reason, created_by) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(employee_id, day) DO UPDATE SET day_type = excluded.day_type, reason = excluded.reason, created_by = excluded.created_by`,
  ).bind(employeeId, day, dayType, text(body.reason) || null, actor.id).run();
  await audit(db, actor, `Day marked ${dayType}`, "attendance_day_overrides", employeeId, day);
  return json({ ok: true });
}

// ---- Employee day-correction requests (half day / full day / timing) ----

async function attendanceRequestList(db: D1Database, user: AppUser) {
  const where = user.role === "Employee" ? "WHERE ar.employee_id = ?" : "WHERE e.employment_status = 'Active'";
  const bind = user.role === "Employee" ? [user.employeeId] : [];
  const rows = await db.prepare(
    `SELECT ar.*, e.full_name AS employee_name, e.employee_code
     FROM attendance_requests ar JOIN employees e ON e.id = ar.employee_id
     ${where} ORDER BY (ar.status = 'Pending') DESC, ar.attendance_date DESC`,
  ).bind(...bind).all();
  return json({ requests: rows.results });
}

async function createAttendanceRequest(db: D1Database, user: AppUser, body: Record<string, unknown>) {
  const employee = await employeeForUser(db, user);
  const day = text(body.attendance_date);
  const requestType = text(body.request_type) || "Timing";
  if (!day) return json({ error: "Choose the date you want corrected" }, 400);
  if (!["Half Day", "Full Day", "Timing"].includes(requestType)) return json({ error: "Invalid request type" }, 400);
  const checkIn = text(body.requested_check_in) || null;
  const checkOut = text(body.requested_check_out) || null;
  if (requestType === "Timing" && !checkIn && !checkOut) return json({ error: "Provide a requested check-in or check-out time" }, 400);
  if (!text(body.reason)) return json({ error: "Please add a reason" }, 400);

  await db.prepare(
    "INSERT INTO attendance_requests (employee_id, attendance_date, requested_check_in, requested_check_out, reason, request_type) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(employee.id, day, checkIn, checkOut, text(body.reason), requestType).run();
  await notifyAdmins(db, "Attendance correction request", `${employee.full_name} requested a ${requestType.toLowerCase()} correction for ${day}.`);
  return json({ ok: true });
}

async function decideAttendanceRequest(db: D1Database, actor: AppUser, id: number, body: Record<string, unknown>) {
  const status = text(body.status);
  if (!["Approved", "Rejected"].includes(status)) return json({ error: "Invalid status" }, 400);
  const req = await db.prepare(
    "SELECT ar.*, e.user_id FROM attendance_requests ar JOIN employees e ON e.id = ar.employee_id WHERE ar.id = ?",
  ).bind(id).first<Record<string, unknown>>();
  if (!req) return json({ error: "Request not found" }, 404);
  if (req.status !== "Pending") return json({ error: "This request was already decided" }, 400);

  if (status === "Approved") {
    const employeeId = Number(req.employee_id);
    const day = String(req.attendance_date);
    const type = String(req.request_type || "Timing");
    if (type === "Half Day" || type === "Full Day") {
      // Applied as a day override so payroll picks it up immediately.
      await db.prepare(
        `INSERT INTO attendance_day_overrides (employee_id, day, day_type, reason, created_by) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(employee_id, day) DO UPDATE SET day_type = excluded.day_type, reason = excluded.reason, created_by = excluded.created_by`,
      ).bind(employeeId, day, type === "Half Day" ? "Half Day" : "Paid", `Employee request: ${text(req.reason)}`, actor.id).run();
    } else {
      // Timing correction — update (or create) the attendance row for that day.
      const existing = await db.prepare("SELECT * FROM attendance WHERE employee_id = ? AND attendance_date = ?").bind(employeeId, day).first<Record<string, string>>();
      const checkIn = (req.requested_check_in as string) || existing?.check_in || null;
      const checkOut = (req.requested_check_out as string) || existing?.check_out || null;
      let hours = checkIn && checkOut ? hoursBetween(checkIn, checkOut) : Number(existing?.total_hours ?? 0);
      if (existing) hours = Math.max(0, hours - await breakHoursFor(db, existing));
      const employeeRow = await db.prepare(employeeSelect("WHERE e.id = ?")).bind(employeeId).first<Record<string, unknown>>();
      const shift = employeeRow ? await effectiveShift(db, employeeRow) : { half_day_min_hours: 4 };
      const attStatus = checkIn && checkOut ? (hours < Number(shift.half_day_min_hours) ? "Half Day" : "Present") : (existing?.status || "Present");
      await db.prepare(
        `INSERT INTO attendance (employee_id, attendance_date, check_in, check_out, total_hours, status)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(employee_id, attendance_date) DO UPDATE SET check_in = excluded.check_in, check_out = excluded.check_out,
           total_hours = excluded.total_hours, status = excluded.status,
           missed_checkout = CASE WHEN excluded.check_out IS NOT NULL THEN 0 ELSE attendance.missed_checkout END,
           updated_at = CURRENT_TIMESTAMP`,
      ).bind(employeeId, day, checkIn, checkOut, hours, attStatus).run();
    }
  }

  await db.prepare("UPDATE attendance_requests SET status = ?, admin_note = ?, decided_by = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ?")
    .bind(status, text(body.admin_note), actor.id, id).run();
  await notify(db, Number(req.user_id), `Attendance request ${status.toLowerCase()}`, `Your correction for ${req.attendance_date} was ${status.toLowerCase()}.`);
  await audit(db, actor, `Attendance request ${status.toLowerCase()}`, "attendance_requests", id, String(req.attendance_date));
  return json({ ok: true });
}

async function notifyAdmins(db: D1Database, title: string, message: string) {
  const admins = await db.prepare("SELECT id FROM users WHERE role = 'Superadmin' AND is_active = 1").all<{ id: number }>();
  for (const admin of admins.results) await notify(db, admin.id, title, message);
}

async function leaveDays(db: D1Database, employeeId: number, month: number, year: number, paid: boolean) {
  const monthValue = `${year}-${pad(month)}`;
  return scalar(
    db,
    `SELECT COALESCE(SUM(lr.days), 0) FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
     WHERE lr.employee_id = ? AND lr.status = 'Approved' AND lt.is_paid = ? AND substr(lr.start_date, 1, 7) = ?`,
    employeeId,
    paid ? 1 : 0,
    monthValue,
  );
}

async function scalar(db: D1Database, sql: string, ...params: unknown[]) {
  const row = await db.prepare(sql).bind(...params).first<Record<string, number>>();
  return Number(Object.values(row ?? { value: 0 })[0] ?? 0);
}

async function audit(db: D1Database, actor: AppUser, action: string, entity: string, id: number | undefined, details: string) {
  await db.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)")
    .bind(actor.id, action, entity, id ?? null, details).run();
}

async function notify(db: D1Database, userId: number, title: string, message: string) {
  await db.prepare("INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)").bind(userId, title, message).run();
}

function requireAdmin(user: AppUser) {
  if (user.role !== "Superadmin") throw new Error("Superadmin access required");
}

function validateEmployee(body: Record<string, unknown>) {
  for (const key of ["employee_code", "full_name", "email", "joining_date"]) {
    if (!text(body[key])) throw new Error(`${key.replace("_", " ")} is required`);
  }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  return await request.json<Record<string, unknown>>().catch(() => ({}));
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...headers } });
}

function html(body: string) {
  return new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function cookie(request: Request, name: string) {
  const header = request.headers.get("Cookie") ?? "";
  return header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
}

// The name to show for a signed-in user when there is no employee record.
function displayNameOf(user: AppUser) {
  if (user.employeeName) return user.employeeName;
  const handle = user.email.split("@")[0];
  return handle.charAt(0).toUpperCase() + handle.slice(1);
}

function compactUser(row: Record<string, string | number>): AppUser {
  return {
    id: Number(row.id),
    email: String(row.email),
    role: row.role as AppUser["role"],
    employeeId: row.employeeId ? Number(row.employeeId) : undefined,
    employeeName: row.employeeName ? String(row.employeeName) : undefined,
  };
}

async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 100000;
  const key = await crypto.subtle.importKey("raw", encoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${hex(salt)}$${hex(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, stored: string) {
  const [method, iterationsText, saltHex, hashHex] = stored.split("$");
  if (method !== "pbkdf2") return false;
  const salt = fromHex(saltHex);
  const key = await crypto.subtle.importKey("raw", encoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: Number(iterationsText) }, key, 256);
  return hex(new Uint8Array(bits)) === hashHex;
}

async function signSession(user: AppUser, secret = "dev-fast-hrms-secret") {
  const payload = base64url(JSON.stringify(user));
  return `${payload}.${await hmac(payload, secret)}`;
}

async function verifySession(token: string, secret = "dev-fast-hrms-secret") {
  const [payload, signature] = token.split(".");
  if (!payload || signature !== await hmac(payload, secret)) return null;
  try {
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as AppUser;
  } catch {
    return null;
  }
}

async function hmac(value: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", encoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder().encode(value))));
}

function base64url(value: string) {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function encoder() {
  return new TextEncoder();
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function numOrNull(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// Accept a base64 data URL for an uploaded document; cap at ~2MB to protect the D1 row.
function docOrNull(value: unknown) {
  const str = typeof value === "string" ? value.trim() : "";
  if (!str) return null;
  if (!str.startsWith("data:")) return null;
  if (str.length > 2_800_000) throw new Error("Document is too large (max ~2MB). Please upload a smaller file.");
  return str;
}
// Attendance rules (late mark, shift hours) are configured in local Indian time,
// but Workers run in UTC — format all dates/times in IST so they match.
const timeZone = "Asia/Kolkata";

function dateOnly(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function timeOnly(date = new Date()) {
  // Seconds precision so the client work timer starts from zero at check-in.
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(date);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function inclusiveDays(start: string, end: string) {
  return Math.floor((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
}

function toSeconds(value: string) {
  const [h = 0, m = 0, s = 0] = value.split(":").map(Number);
  return h * 3600 + m * 60 + s;
}

function hoursBetween(start: string, end: string) {
  return Math.max(0, Math.round(((toSeconds(end) - toSeconds(start)) / 3600) * 100) / 100);
}

function workingDayCount(year: number, month: number, workingDays: string) {
  const allowed = new Set(workingDays.split(",").map((item) => item.trim()));
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let count = 0;
  for (let day = 1; day <= days; day += 1) {
    if (allowed.has(labels[new Date(Date.UTC(year, month - 1, day)).getUTCDay()])) count += 1;
  }
  return count;
}

function monthName(month: number) {
  return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
}

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function hex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string) {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

function csvCell(value: unknown) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] ?? char);
}
