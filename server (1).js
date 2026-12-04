/**
 * ============================================================================
 *  EduCore — Full Stack Student Management System
 *  Codomax Academy · Week 4 Project
 * ----------------------------------------------------------------------------
 *  Stack     : React.js (frontend) · Node.js + Express.js (REST API) · MySQL
 *  Single file: this one file contains the API, the DB bootstrap + 500 seeded
 *               records, AND the complete React UI (served from "/").
 *
 *  RUN
 *    1. npm init -y
 *    2. npm install express mysql2 cors
 *    3. Set your MySQL password (see CONFIG below, or use env variables)
 *         Windows (PowerShell):  $env:DB_PASSWORD="yourpassword"; node server.js
 *         or just edit the default value in CONFIG.
 *    4. node server.js   ->   open  http://localhost:5000
 *
 *  REST API
 *    GET    /api/students          search · filter · sort · paginate
 *    GET    /api/students/:id
 *    POST   /api/students
 *    PUT    /api/students/:id
 *    DELETE /api/students/:id
 *    GET    /api/stats             dashboard analytics
 *    GET    /api/meta              dropdown values
 *    POST   /api/reseed            reset database with 500 fresh records
 * ============================================================================
 */

const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

/* ----------------------------------------------------------------------------
 *  CONFIG
 * -------------------------------------------------------------------------- */
const CONFIG = {
  port: process.env.PORT || 5000,
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined, // needed by most cloud MySQL (Aiven, TiDB...)
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'your_mysql_password',
    database: process.env.DB_NAME || 'student_management',
  },
  seedCount: 500,
};

const META = {
  departments: ['CSE', 'IT', 'AI & DS', 'ECE', 'EEE', 'MECH', 'CIVIL', 'CSBS'],
  statuses: ['Active', 'Inactive', 'Graduated'],
  genders: ['Male', 'Female', 'Other'],
  years: [1, 2, 3, 4],
};

const SORTABLE = ['id', 'student_id', 'name', 'department', 'year', 'cgpa', 'city', 'status', 'created_at'];

let pool;

/* ----------------------------------------------------------------------------
 *  DATABASE — create schema + seed realistic data
 * -------------------------------------------------------------------------- */
const FIRST = [
  'Arun', 'Karthik', 'Vignesh', 'Suresh', 'Ramesh', 'Gokul', 'Dinesh', 'Harish', 'Naveen', 'Pradeep',
  'Surya', 'Manoj', 'Praveen', 'Ajay', 'Bharath', 'Sanjay', 'Lokesh', 'Vishnu', 'Hari', 'Kishore',
  'Priya', 'Divya', 'Kavya', 'Anitha', 'Meena', 'Swetha', 'Nandhini', 'Deepika', 'Keerthana', 'Lakshmi',
  'Pavithra', 'Janani', 'Harini', 'Sneha', 'Aishwarya', 'Revathi', 'Gayathri', 'Sowmya', 'Yamini', 'Thara',
];
const LAST = [
  'Kumar', 'Raj', 'Murthy', 'Selvam', 'Krishnan', 'Subramanian', 'Pandian', 'Ganesan', 'Venkatesh', 'Rajan',
  'Natarajan', 'Sundaram', 'Balaji', 'Chandran', 'Iyer', 'Nair', 'Reddy', 'Mohan', 'Prakash', 'Saravanan',
  'Devi', 'Shankar', 'Anand', 'Velan', 'Mani', 'Ramasamy', 'Perumal', 'Arumugam', 'Kannan', 'Thangavel',
];
const CITIES = [
  'Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli', 'Erode', 'Vellore',
  'Thanjavur', 'Tiruppur', 'Dindigul', 'Karur', 'Nagercoil', 'Hosur', 'Bengaluru', 'Hyderabad',
];

// Deterministic pseudo-random generator so the demo data is always consistent
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateStudents(count) {
  const rnd = makeRng(2026);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const rows = [];
  for (let i = 1; i <= count; i++) {
    const first = pick(FIRST);
    const last = pick(LAST);
    const female = ['Priya', 'Divya', 'Kavya', 'Anitha', 'Meena', 'Swetha', 'Nandhini', 'Deepika', 'Keerthana',
      'Lakshmi', 'Pavithra', 'Janani', 'Harini', 'Sneha', 'Aishwarya', 'Revathi', 'Gayathri', 'Sowmya',
      'Yamini', 'Thara'].includes(first);
    const year = 1 + Math.floor(rnd() * 4);
    const r = rnd();
    const status = year === 4 && r < 0.35 ? 'Graduated' : r > 0.93 ? 'Inactive' : 'Active';
    const cgpa = Math.min(9.9, Math.round((5.5 + rnd() * 4.4) * 100) / 100);
    const phone = pick(['9', '8', '7', '6']) + String(Math.floor(rnd() * 1e9)).padStart(9, '0');
    const daysAgo = Math.floor(rnd() * 540);
    const created = new Date(Date.now() - daysAgo * 86400000);
    rows.push([
      'STU' + String(2026000 + i),
      first + ' ' + last,
      (first + '.' + last + i).toLowerCase() + '@college.edu.in',
      phone,
      female ? 'Female' : rnd() > 0.985 ? 'Other' : 'Male',
      pick(META.departments),
      year,
      cgpa,
      pick(CITIES),
      status,
      created,
    ]);
  }
  return rows;
}

async function insertStudents(rows) {
  const CHUNK = 250;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await pool.query(
      'INSERT INTO students (student_id, name, email, phone, gender, department, year, cgpa, city, status, created_at) VALUES ?',
      [rows.slice(i, i + CHUNK)]
    );
  }
}

async function initDatabase() {
  try {
    const boot = await mysql.createConnection({
      host: CONFIG.db.host,
      port: CONFIG.db.port,
      ssl: CONFIG.db.ssl,
      user: CONFIG.db.user,
      password: CONFIG.db.password,
    });
    await boot.query('CREATE DATABASE IF NOT EXISTS `' + CONFIG.db.database + '` CHARACTER SET utf8mb4');
    await boot.end();
  } catch (e) {
    // Cloud MySQL often blocks CREATE DATABASE; the database already exists there, so continue
    console.log('  (skipped CREATE DATABASE: ' + e.message + ')');
  }

  pool = mysql.createPool({
    ...CONFIG.db,
    waitForConnections: true,
    connectionLimit: 10,
    decimalNumbers: true,
  });

  await pool.query(
    'CREATE TABLE IF NOT EXISTS students (' +
      'id INT AUTO_INCREMENT PRIMARY KEY,' +
      'student_id VARCHAR(30) NOT NULL UNIQUE,' +
      'name VARCHAR(100) NOT NULL,' +
      'email VARCHAR(120) NOT NULL UNIQUE,' +
      'phone VARCHAR(15) NOT NULL,' +
      'gender ENUM("Male","Female","Other") NOT NULL DEFAULT "Male",' +
      'department VARCHAR(30) NOT NULL,' +
      'year TINYINT NOT NULL,' +
      'cgpa DECIMAL(4,2) NOT NULL DEFAULT 0,' +
      'city VARCHAR(60) NOT NULL,' +
      'status ENUM("Active","Inactive","Graduated") NOT NULL DEFAULT "Active",' +
      'created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,' +
      'INDEX idx_department (department),' +
      'INDEX idx_status (status),' +
      'INDEX idx_name (name)' +
      ')'
  );

  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM students');
  if (total === 0) {
    console.log('  Seeding ' + CONFIG.seedCount + ' student records...');
    await insertStudents(generateStudents(CONFIG.seedCount));
  }
}

/* ----------------------------------------------------------------------------
 *  VALIDATION
 * -------------------------------------------------------------------------- */
function validateStudent(b) {
  const errors = {};
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim();
  const phone = String(b.phone || '').trim();
  const city = String(b.city || '').trim();
  const year = Number(b.year);
  const cgpa = Number(b.cgpa);

  if (name.length < 2) errors.name = 'Name must be at least 2 characters';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address';
  if (!/^[6-9]\d{9}$/.test(phone)) errors.phone = 'Enter a valid 10-digit mobile number';
  if (!META.departments.includes(b.department)) errors.department = 'Select a department';
  if (!META.years.includes(year)) errors.year = 'Year must be 1 to 4';
  if (Number.isNaN(cgpa) || b.cgpa === '' || cgpa < 0 || cgpa > 10) errors.cgpa = 'CGPA must be between 0 and 10';
  if (city.length < 2) errors.city = 'City is required';
  if (!META.statuses.includes(b.status)) errors.status = 'Select a status';
  if (!META.genders.includes(b.gender)) errors.gender = 'Select a gender';

  return {
    errors,
    clean: { name, email, phone, city, year, cgpa: Math.round(cgpa * 100) / 100, department: b.department, status: b.status, gender: b.gender },
  };
}

/* ----------------------------------------------------------------------------
 *  EXPRESS APP + REST API
 * -------------------------------------------------------------------------- */
const app = express();
app.use(cors());
app.use(express.json());

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'A student with this email already exists', errors: { email: 'Email already in use' } });
    }
    console.error(err);
    res.status(500).json({ message: 'Internal server error' });
  });

app.get('/api/meta', (req, res) => res.json(META));

// LIST — search, filter, sort, paginate
app.get('/api/students', wrap(async (req, res) => {
  const { search = '', department = '', year = '', status = '', sort = 'id', order = 'desc' } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 10));

  const where = [];
  const params = [];
  if (String(search).trim()) {
    const q = '%' + String(search).trim() + '%';
    where.push('(name LIKE ? OR email LIKE ? OR student_id LIKE ? OR phone LIKE ? OR city LIKE ?)');
    params.push(q, q, q, q, q);
  }
  if (department) { where.push('department = ?'); params.push(department); }
  if (year) { where.push('year = ?'); params.push(Number(year)); }
  if (status) { where.push('status = ?'); params.push(status); }

  const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const sortCol = SORTABLE.includes(sort) ? sort : 'id';
  const dir = order === 'asc' ? 'ASC' : 'DESC';

  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM students' + whereSql, params);
  const [rows] = await pool.query(
    'SELECT * FROM students' + whereSql + ' ORDER BY ' + sortCol + ' ' + dir + ', id DESC LIMIT ? OFFSET ?',
    [...params, limit, (page - 1) * limit]
  );

  res.json({ data: rows, pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) } });
}));

// STATS — dashboard analytics
app.get('/api/stats', wrap(async (req, res) => {
  const [[summary]] = await pool.query(
    'SELECT COUNT(*) AS total, ROUND(AVG(cgpa),2) AS avgCgpa, ' +
      'SUM(status="Active") AS active, SUM(status="Graduated") AS graduated, SUM(status="Inactive") AS inactive, ' +
      'SUM(cgpa >= 9) AS toppers FROM students'
  );
  const [byDepartment] = await pool.query(
    'SELECT department, COUNT(*) AS count, ROUND(AVG(cgpa),2) AS avgCgpa FROM students GROUP BY department ORDER BY count DESC'
  );
  const [byYear] = await pool.query('SELECT year, COUNT(*) AS count FROM students GROUP BY year ORDER BY year');
  const [byCity] = await pool.query('SELECT city, COUNT(*) AS count FROM students GROUP BY city ORDER BY count DESC LIMIT 6');
  const [topPerformers] = await pool.query('SELECT id, student_id, name, department, year, cgpa FROM students ORDER BY cgpa DESC, id ASC LIMIT 6');
  const [recent] = await pool.query('SELECT id, student_id, name, department, created_at FROM students ORDER BY created_at DESC, id DESC LIMIT 6');
  res.json({ summary, byDepartment, byYear, byCity, topPerformers, recent });
}));

// READ one
app.get('/api/students/:id', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM students WHERE id = ?', [req.params.id]);
  if (!rows.length) return res.status(404).json({ message: 'Student not found' });
  res.json(rows[0]);
}));

// CREATE
app.post('/api/students', wrap(async (req, res) => {
  const { errors, clean } = validateStudent(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Validation failed', errors });

  const tmpId = 'TMP' + Date.now() + Math.floor(Math.random() * 1000);
  const [result] = await pool.query(
    'INSERT INTO students (student_id, name, email, phone, gender, department, year, cgpa, city, status) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [tmpId, clean.name, clean.email, clean.phone, clean.gender, clean.department, clean.year, clean.cgpa, clean.city, clean.status]
  );
  const studentId = 'STU' + String(2026000 + result.insertId);
  await pool.query('UPDATE students SET student_id = ? WHERE id = ?', [studentId, result.insertId]);
  const [rows] = await pool.query('SELECT * FROM students WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
}));

// UPDATE
app.put('/api/students/:id', wrap(async (req, res) => {
  const { errors, clean } = validateStudent(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Validation failed', errors });

  const [result] = await pool.query(
    'UPDATE students SET name=?, email=?, phone=?, gender=?, department=?, year=?, cgpa=?, city=?, status=? WHERE id=?',
    [clean.name, clean.email, clean.phone, clean.gender, clean.department, clean.year, clean.cgpa, clean.city, clean.status, req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: 'Student not found' });
  const [rows] = await pool.query('SELECT * FROM students WHERE id = ?', [req.params.id]);
  res.json(rows[0]);
}));

// DELETE
app.delete('/api/students/:id', wrap(async (req, res) => {
  const [result] = await pool.query('DELETE FROM students WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Student not found' });
  res.json({ message: 'Student deleted successfully' });
}));

// RESET demo data
app.post('/api/reseed', wrap(async (req, res) => {
  await pool.query('TRUNCATE TABLE students');
  await insertStudents(generateStudents(CONFIG.seedCount));
  res.json({ message: 'Database reset with ' + CONFIG.seedCount + ' records' });
}));

// Frontend
app.get('/', (req, res) => res.type('html').send(HTML));
app.use('/api', (req, res) => res.status(404).json({ message: 'Route not found' }));

/* ----------------------------------------------------------------------------
 *  START
 * -------------------------------------------------------------------------- */
async function start() {
  try {
    await initDatabase();
    app.listen(CONFIG.port, () => {
      console.log('\n  EduCore Student Management System');
      console.log('  --------------------------------------');
      console.log('  App  : http://localhost:' + CONFIG.port);
      console.log('  API  : http://localhost:' + CONFIG.port + '/api/students\n');
    });
  } catch (err) {
    console.error('\n  Could not start the server: ' + err.message);
    console.error('  Check that MySQL is running and DB_USER / DB_PASSWORD are correct.\n');
    process.exit(1);
  }
}

/* ============================================================================
 *  FRONTEND — React 18 (UMD + Babel standalone), served from "/"
 *  NOTE: no backticks or dollar-brace inside this block (it is a raw string).
 * ============================================================================ */
const HTML = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>EduCore · Student Management System</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
<style>
  :root {
    --bg: #f4f6fb; --surface: #ffffff; --surface2: #f8f9fd; --border: #e6e9f2;
    --text: #151a2d; --muted: #6b7390; --primary: #5b5bf0; --primary2: #8b5cf6;
    --success: #12b76a; --warning: #f79009; --danger: #f04438; --info: #0ea5e9;
    --shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.06);
    --grad: linear-gradient(135deg, #5b5bf0 0%, #8b5cf6 60%, #c026d3 100%);
  }
  [data-theme="dark"] {
    --bg: #0c0f1d; --surface: #141830; --surface2: #1a1f3b; --border: #262c4d;
    --text: #eef0fb; --muted: #959cc0; --shadow: 0 1px 2px rgba(0,0,0,.3), 0 8px 24px rgba(0,0,0,.35);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Inter', system-ui, sans-serif; background: var(--bg); color: var(--text); font-size: 14px; transition: background .25s, color .25s; }
  button, input, select { font-family: inherit; font-size: inherit; color: inherit; }
  button { cursor: pointer; }
  svg.ic { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }

  .app { display: grid; grid-template-columns: 252px 1fr; min-height: 100vh; }
  .sidebar { background: var(--surface); border-right: 1px solid var(--border); padding: 22px 16px; position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 6px; }
  .brand { display: flex; align-items: center; gap: 12px; padding: 4px 10px 22px; }
  .brand-logo { width: 40px; height: 40px; border-radius: 12px; background: var(--grad); display: grid; place-items: center; color: #fff; font-weight: 800; font-size: 18px; box-shadow: 0 6px 18px rgba(91,91,240,.45); }
  .brand h1 { font-size: 18px; font-weight: 800; letter-spacing: -.3px; }
  .brand small { color: var(--muted); font-size: 11px; font-weight: 500; }
  .nav-label { font-size: 11px; font-weight: 700; color: var(--muted); letter-spacing: .08em; padding: 10px 12px 6px; text-transform: uppercase; }
  .nav-btn { display: flex; align-items: center; gap: 12px; padding: 11px 12px; border: 0; background: transparent; border-radius: 12px; color: var(--muted); font-weight: 600; text-align: left; transition: .18s; }
  .nav-btn:hover { background: var(--surface2); color: var(--text); }
  .nav-btn.active { background: var(--grad); color: #fff; box-shadow: 0 8px 20px rgba(91,91,240,.35); }
  .side-foot { margin-top: auto; padding: 14px; border-radius: 14px; background: var(--surface2); border: 1px solid var(--border); font-size: 12px; color: var(--muted); line-height: 1.5; }
  .side-foot b { color: var(--text); display: block; margin-bottom: 2px; }

  .main { padding: 26px 32px 40px; min-width: 0; }
  .topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 26px; gap: 16px; flex-wrap: wrap; }
  .topbar h2 { font-size: 26px; font-weight: 800; letter-spacing: -.5px; }
  .topbar p { color: var(--muted); margin-top: 3px; }
  .top-actions { display: flex; gap: 10px; align-items: center; }

  .btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); font-weight: 600; transition: .18s; }
  .btn:hover { transform: translateY(-1px); border-color: var(--primary); }
  .btn.primary { background: var(--grad); color: #fff; border: 0; box-shadow: 0 8px 20px rgba(91,91,240,.35); }
  .btn.danger { background: var(--danger); color: #fff; border: 0; }
  .btn.icon { padding: 10px; }
  .btn:disabled { opacity: .5; cursor: not-allowed; transform: none; }

  .grid-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; margin-bottom: 22px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 18px; box-shadow: var(--shadow); }
  .stat { padding: 20px; display: flex; gap: 16px; align-items: center; position: relative; overflow: hidden; }
  .stat .ico { width: 50px; height: 50px; border-radius: 14px; display: grid; place-items: center; color: #fff; }
  .stat .ico svg { width: 24px; height: 24px; }
  .stat h3 { font-size: 28px; font-weight: 800; letter-spacing: -.5px; line-height: 1.1; }
  .stat span { color: var(--muted); font-weight: 500; font-size: 13px; }
  .stat::after { content: ''; position: absolute; right: -30px; top: -30px; width: 110px; height: 110px; border-radius: 50%; background: var(--c); opacity: .09; }

  .grid-2 { display: grid; grid-template-columns: 1.5fr 1fr; gap: 18px; margin-bottom: 18px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
  .panel { padding: 22px; }
  .panel h4 { font-size: 15px; font-weight: 700; margin-bottom: 4px; }
  .panel .sub { color: var(--muted); font-size: 12.5px; margin-bottom: 18px; }

  .bar-row { display: grid; grid-template-columns: 74px 1fr 44px; align-items: center; gap: 12px; margin-bottom: 12px; }
  .bar-row label { font-weight: 600; font-size: 13px; }
  .bar-track { height: 12px; background: var(--surface2); border-radius: 999px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 999px; background: var(--grad); transition: width .8s cubic-bezier(.2,.8,.2,1); }
  .bar-row span { text-align: right; font-weight: 700; color: var(--muted); }

  .donut-wrap { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; justify-content: center; }
  .donut { width: 150px; height: 150px; border-radius: 50%; position: relative; }
  .donut::after { content: ''; position: absolute; inset: 22px; background: var(--surface); border-radius: 50%; }
  .donut-center { position: absolute; inset: 0; display: grid; place-items: center; z-index: 2; text-align: center; }
  .donut-center b { font-size: 24px; font-weight: 800; display: block; line-height: 1; }
  .donut-center small { color: var(--muted); font-size: 11px; }
  .legend div { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; font-weight: 600; }
  .legend i { width: 12px; height: 12px; border-radius: 4px; display: inline-block; }
  .legend span { color: var(--muted); margin-left: auto; padding-left: 16px; font-weight: 500; }

  .list-item { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px dashed var(--border); }
  .list-item:last-child { border: 0; }
  .list-item .meta { flex: 1; min-width: 0; }
  .list-item .meta b { display: block; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .list-item .meta small { color: var(--muted); }
  .score { font-weight: 800; color: var(--success); }

  .avatar { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: #fff; font-weight: 700; font-size: 13px; flex-shrink: 0; }

  .toolbar { padding: 16px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 18px; }
  .search { position: relative; flex: 1 1 280px; }
  .search svg { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--muted); }
  .input, .select { width: 100%; padding: 11px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--surface2); outline: none; transition: .18s; }
  .search .input { padding-left: 42px; }
  .input:focus, .select:focus { border-color: var(--primary); box-shadow: 0 0 0 4px rgba(91,91,240,.15); background: var(--surface); }
  .select { width: auto; min-width: 130px; }

  .table-card { overflow: hidden; }
  .table-scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; min-width: 900px; }
  th { text-align: left; padding: 14px 18px; font-size: 11.5px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); background: var(--surface2); border-bottom: 1px solid var(--border); user-select: none; white-space: nowrap; }
  th.sortable { cursor: pointer; }
  th.sortable:hover { color: var(--primary); }
  td { padding: 13px 18px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  tbody tr { transition: background .15s; }
  tbody tr:hover { background: var(--surface2); }
  .who { display: flex; align-items: center; gap: 12px; }
  .who b { display: block; font-weight: 600; }
  .who small { color: var(--muted); }
  .chip { display: inline-block; padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .chip.Active { background: rgba(18,183,106,.14); color: var(--success); }
  .chip.Inactive { background: rgba(240,68,56,.14); color: var(--danger); }
  .chip.Graduated { background: rgba(14,165,233,.14); color: var(--info); }
  .dept { padding: 4px 10px; border-radius: 8px; background: rgba(91,91,240,.12); color: var(--primary); font-weight: 700; font-size: 12px; }
  .cgpa { font-weight: 800; }
  .row-actions { display: flex; gap: 6px; }
  .mini { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); color: var(--muted); transition: .15s; }
  .mini:hover { color: var(--primary); border-color: var(--primary); }
  .mini.del:hover { color: var(--danger); border-color: var(--danger); }

  .pager { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; gap: 12px; flex-wrap: wrap; }
  .pager .info { color: var(--muted); }
  .pages { display: flex; gap: 6px; align-items: center; }
  .pg { min-width: 36px; height: 36px; padding: 0 8px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface); font-weight: 600; display: grid; place-items: center; }
  .pg:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
  .pg.on { background: var(--grad); color: #fff; border: 0; }
  .pg:disabled { opacity: .4; cursor: not-allowed; }

  .empty { text-align: center; padding: 60px 20px; color: var(--muted); }
  .empty .big { font-size: 46px; margin-bottom: 8px; }
  .skeleton { height: 14px; border-radius: 6px; background: linear-gradient(90deg, var(--surface2) 25%, var(--border) 50%, var(--surface2) 75%); background-size: 200% 100%; animation: sh 1.2s infinite; }
  @keyframes sh { to { background-position: -200% 0; } }

  .overlay { position: fixed; inset: 0; background: rgba(8,10,24,.55); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 50; padding: 16px; animation: fade .2s; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { transform: translateY(14px) scale(.98); opacity: 0; } }
  .modal { width: 100%; max-width: 640px; max-height: 92vh; overflow-y: auto; background: var(--surface); border-radius: 22px; border: 1px solid var(--border); box-shadow: 0 30px 80px rgba(0,0,0,.4); animation: pop .25s; }
  .modal.sm { max-width: 420px; }
  .modal-head { display: flex; justify-content: space-between; align-items: center; padding: 22px 26px 8px; }
  .modal-head h3 { font-size: 20px; font-weight: 800; }
  .modal-body { padding: 14px 26px 6px; }
  .modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 18px 26px 24px; }
  .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .field label { display: block; font-weight: 600; font-size: 12.5px; margin-bottom: 6px; color: var(--muted); }
  .field .select { width: 100%; }
  .field.err .input, .field.err .select { border-color: var(--danger); }
  .field .msg { color: var(--danger); font-size: 12px; margin-top: 5px; }
  .field.full { grid-column: 1 / -1; }

  .toast-wrap { position: fixed; right: 22px; bottom: 22px; display: flex; flex-direction: column; gap: 10px; z-index: 100; }
  .toast { padding: 14px 18px; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow); font-weight: 600; display: flex; gap: 10px; align-items: center; animation: pop .25s; border-left: 4px solid var(--success); }
  .toast.error { border-left-color: var(--danger); }

  .splash { min-height: 60vh; display: grid; place-items: center; color: var(--muted); }

  @media (max-width: 1100px) { .grid-stats { grid-template-columns: repeat(2, 1fr); } .grid-2, .grid-3 { grid-template-columns: 1fr; } }
  @media (max-width: 820px) {
    .app { grid-template-columns: 1fr; }
    .sidebar { position: static; height: auto; flex-direction: row; flex-wrap: wrap; align-items: center; padding: 12px; }
    .brand { padding: 0 8px 0 0; } .nav-label, .side-foot { display: none; }
    .main { padding: 18px 14px 30px; } .grid-stats { grid-template-columns: 1fr; } .form-grid { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<div id="root"></div>

<script crossorigin src="https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js"></script>
<script crossorigin src="https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.24.7/babel.min.js"></script>

<script type="text/babel">
const { useState, useEffect, useRef, useCallback } = React;

/* ---------- helpers ---------- */
async function api(path, options) {
  const res = await fetch('/api' + path, Object.assign({ headers: { 'Content-Type': 'application/json' } }, options));
  const body = await res.json().catch(function () { return {}; });
  if (!res.ok) { const e = new Error(body.message || 'Request failed'); e.errors = body.errors; throw e; }
  return body;
}
function useDebounce(value, ms) {
  const [v, setV] = useState(value);
  useEffect(function () { const t = setTimeout(function () { setV(value); }, ms); return function () { clearTimeout(t); }; }, [value, ms]);
  return v;
}
function initials(name) { return name.split(' ').map(function (p) { return p[0]; }).slice(0, 2).join('').toUpperCase(); }
function hue(name) { let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360; return h; }
function Avatar({ name }) {
  const h = hue(name);
  return <div className="avatar" style={{ background: 'linear-gradient(135deg, hsl(' + h + ',70%,55%), hsl(' + ((h + 40) % 360) + ',70%,45%))' }}>{initials(name)}</div>;
}

const PATHS = {
  dashboard: 'M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  search: 'M21 21l-4.3-4.3 M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z',
  plus: 'M12 5v14 M5 12h14',
  edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  x: 'M18 6L6 18 M6 6l12 12',
  left: 'M15 18l-6-6 6-6', right: 'M9 18l6-6-6-6',
  check: 'M20 6L9 17l-5-5', cap: 'M22 10L12 5 2 10l10 5 10-5z M6 12v5c3 2 9 2 12 0v-5', award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z M8.2 13.9L7 23l5-3 5 3-1.2-9.1', pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
};
function Icon({ name }) { return <svg className="ic" viewBox="0 0 24 24"><path d={PATHS[name]} /></svg>; }

/* ---------- toast ---------- */
function Toasts({ items }) {
  return <div className="toast-wrap">{items.map(function (t) { return <div key={t.id} className={'toast ' + (t.type || '')}><Icon name={t.type === 'error' ? 'x' : 'check'} />{t.text}</div>; })}</div>;
}

/* ---------- dashboard ---------- */
function StatCard({ label, value, icon, color }) {
  return (
    <div className="card stat" style={{ '--c': color }}>
      <div className="ico" style={{ background: color }}><Icon name={icon} /></div>
      <div><h3>{value}</h3><span>{label}</span></div>
    </div>
  );
}

function Dashboard({ refreshKey }) {
  const [stats, setStats] = useState(null);
  useEffect(function () { api('/stats').then(setStats); }, [refreshKey]);
  if (!stats) return <div className="splash">Loading analytics...</div>;
  const s = stats.summary;
  const maxDept = Math.max.apply(null, stats.byDepartment.map(function (d) { return d.count; }));
  const maxYear = Math.max.apply(null, stats.byYear.map(function (d) { return d.count; }));
  const maxCity = Math.max.apply(null, stats.byCity.map(function (d) { return d.count; }));
  const segs = [['Active', Number(s.active), '#12b76a'], ['Graduated', Number(s.graduated), '#0ea5e9'], ['Inactive', Number(s.inactive), '#f04438']];
  let acc = 0; const parts = [];
  segs.forEach(function (g) { const start = acc; acc += (g[1] / s.total) * 100; parts.push(g[2] + ' ' + start + '% ' + acc + '%'); });

  return (
    <div>
      <div className="grid-stats">
        <StatCard label="Total Students" value={s.total} icon="users" color="#5b5bf0" />
        <StatCard label="Active Students" value={s.active} icon="pulse" color="#12b76a" />
        <StatCard label="Average CGPA" value={s.avgCgpa} icon="cap" color="#f79009" />
        <StatCard label="Toppers (CGPA 9+)" value={s.toppers} icon="award" color="#c026d3" />
      </div>

      <div className="grid-2">
        <div className="card panel">
          <h4>Students by Department</h4><p className="sub">Enrollment distribution across all branches</p>
          {stats.byDepartment.map(function (d) {
            return <div className="bar-row" key={d.department}><label>{d.department}</label><div className="bar-track"><div className="bar-fill" style={{ width: (d.count / maxDept) * 100 + '%' }} /></div><span>{d.count}</span></div>;
          })}
        </div>
        <div className="card panel">
          <h4>Student Status</h4><p className="sub">Current academic standing</p>
          <div className="donut-wrap">
            <div className="donut" style={{ background: 'conic-gradient(' + parts.join(',') + ')' }}>
              <div className="donut-center"><div><b>{s.total}</b><small>students</small></div></div>
            </div>
            <div className="legend">
              {segs.map(function (g) { return <div key={g[0]}><i style={{ background: g[2] }} />{g[0]}<span>{g[1]}</span></div>; })}
            </div>
          </div>
        </div>
      </div>

      <div className="grid-3">
        <div className="card panel">
          <h4>Year-wise Strength</h4><p className="sub">Students per academic year</p>
          {stats.byYear.map(function (y) {
            return <div className="bar-row" key={y.year}><label>Year {y.year}</label><div className="bar-track"><div className="bar-fill" style={{ width: (y.count / maxYear) * 100 + '%', background: 'linear-gradient(90deg,#0ea5e9,#5b5bf0)' }} /></div><span>{y.count}</span></div>;
          })}
          <h4 style={{ marginTop: 22 }}>Top Cities</h4><p className="sub">Where our students come from</p>
          {stats.byCity.map(function (c) {
            return <div className="bar-row" key={c.city}><label style={{ fontSize: 12 }}>{c.city.slice(0, 9)}</label><div className="bar-track"><div className="bar-fill" style={{ width: (c.count / maxCity) * 100 + '%', background: 'linear-gradient(90deg,#f79009,#f04438)' }} /></div><span>{c.count}</span></div>;
          })}
        </div>
        <div className="card panel">
          <h4>Top Performers</h4><p className="sub">Highest CGPA in the institution</p>
          {stats.topPerformers.map(function (t) {
            return <div className="list-item" key={t.id}><Avatar name={t.name} /><div className="meta"><b>{t.name}</b><small>{t.department} · Year {t.year}</small></div><div className="score">{t.cgpa.toFixed(2)}</div></div>;
          })}
        </div>
        <div className="card panel">
          <h4>Recently Added</h4><p className="sub">Latest admissions</p>
          {stats.recent.map(function (t) {
            return <div className="list-item" key={t.id}><Avatar name={t.name} /><div className="meta"><b>{t.name}</b><small>{t.student_id} · {t.department}</small></div><small style={{ color: 'var(--muted)' }}>{new Date(t.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small></div>;
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- student form modal ---------- */
const EMPTY = { name: '', email: '', phone: '', gender: 'Male', department: 'CSE', year: 1, cgpa: '', city: '', status: 'Active' };

function StudentModal({ meta, student, onClose, onSaved, notify }) {
  const [form, setForm] = useState(student ? Object.assign({}, student) : EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = function (k, v) { setForm(function (f) { return Object.assign({}, f, { [k]: v }); }); };

  async function submit(e) {
    e.preventDefault();
    setSaving(true); setErrors({});
    try {
      if (student) await api('/students/' + student.id, { method: 'PUT', body: JSON.stringify(form) });
      else await api('/students', { method: 'POST', body: JSON.stringify(form) });
      notify(student ? 'Student updated successfully' : 'Student added successfully');
      onSaved();
    } catch (err) {
      setErrors(err.errors || {});
      notify(err.message, 'error');
    } finally { setSaving(false); }
  }

  const Field = function ({ k, label, full, children }) {
    return <div className={'field' + (errors[k] ? ' err' : '') + (full ? ' full' : '')}><label>{label}</label>{children}{errors[k] && <div className="msg">{errors[k]}</div>}</div>;
  };

  return (
    <div className="overlay" onMouseDown={function (e) { if (e.target === e.currentTarget) onClose(); }}>
      <form className="modal" onSubmit={submit}>
        <div className="modal-head"><h3>{student ? 'Edit Student' : 'Add New Student'}</h3><button type="button" className="btn icon" onClick={onClose}><Icon name="x" /></button></div>
        <div className="modal-body"><div className="form-grid">
          <Field k="name" label="Full Name" full><input className="input" value={form.name} onChange={function (e) { set('name', e.target.value); }} placeholder="e.g. Karthik Kumar" /></Field>
          <Field k="email" label="Email"><input className="input" type="email" value={form.email} onChange={function (e) { set('email', e.target.value); }} placeholder="name@college.edu.in" /></Field>
          <Field k="phone" label="Phone"><input className="input" value={form.phone} maxLength={10} onChange={function (e) { set('phone', e.target.value.replace(/\D/g, '')); }} placeholder="10-digit mobile" /></Field>
          <Field k="department" label="Department"><select className="select" value={form.department} onChange={function (e) { set('department', e.target.value); }}>{meta.departments.map(function (d) { return <option key={d}>{d}</option>; })}</select></Field>
          <Field k="year" label="Year"><select className="select" value={form.year} onChange={function (e) { set('year', Number(e.target.value)); }}>{meta.years.map(function (y) { return <option key={y} value={y}>Year {y}</option>; })}</select></Field>
          <Field k="cgpa" label="CGPA (0 - 10)"><input className="input" type="number" step="0.01" min="0" max="10" value={form.cgpa} onChange={function (e) { set('cgpa', e.target.value); }} placeholder="e.g. 8.45" /></Field>
          <Field k="city" label="City"><input className="input" value={form.city} onChange={function (e) { set('city', e.target.value); }} placeholder="e.g. Chennai" /></Field>
          <Field k="gender" label="Gender"><select className="select" value={form.gender} onChange={function (e) { set('gender', e.target.value); }}>{meta.genders.map(function (g) { return <option key={g}>{g}</option>; })}</select></Field>
          <Field k="status" label="Status"><select className="select" value={form.status} onChange={function (e) { set('status', e.target.value); }}>{meta.statuses.map(function (g) { return <option key={g}>{g}</option>; })}</select></Field>
        </div></div>
        <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={saving}>{saving ? 'Saving...' : student ? 'Save Changes' : 'Add Student'}</button></div>
      </form>
    </div>
  );
}

function ConfirmModal({ student, onCancel, onConfirm }) {
  return (
    <div className="overlay" onMouseDown={function (e) { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal sm">
        <div className="modal-head"><h3>Delete student?</h3></div>
        <div className="modal-body" style={{ color: 'var(--muted)', lineHeight: 1.6 }}>
          You are about to permanently delete <b style={{ color: 'var(--text)' }}>{student.name}</b> ({student.student_id}). This action cannot be undone.
        </div>
        <div className="modal-foot"><button className="btn" onClick={onCancel}>Cancel</button><button className="btn danger" onClick={onConfirm}>Delete</button></div>
      </div>
    </div>
  );
}

/* ---------- students table ---------- */
function Students({ meta, refreshKey, onChanged, notify, openAdd, openEdit }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ department: '', year: '', status: '' });
  const [sort, setSort] = useState({ key: 'id', order: 'desc' });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toDelete, setToDelete] = useState(null);
  const debounced = useDebounce(search, 350);

  useEffect(function () { setPage(1); }, [debounced, filters, limit]);

  const query = function (extra) {
    const p = new URLSearchParams(Object.assign({ search: debounced, department: filters.department, year: filters.year, status: filters.status, sort: sort.key, order: sort.order, page: page, limit: limit }, extra));
    return p.toString();
  };

  useEffect(function () {
    let live = true; setLoading(true);
    api('/students?' + query()).then(function (r) { if (live) { setResult(r); setLoading(false); } }).catch(function (e) { notify(e.message, 'error'); setLoading(false); });
    return function () { live = false; };
  }, [debounced, filters, sort, page, limit, refreshKey]);

  function toggleSort(key) { setSort(function (s) { return s.key === key ? { key: key, order: s.order === 'asc' ? 'desc' : 'asc' } : { key: key, order: 'asc' }; }); }
  const arrow = function (k) { return sort.key === k ? (sort.order === 'asc' ? ' \u25B2' : ' \u25BC') : ''; };

  async function exportCsv() {
    const r = await api('/students?' + query({ page: 1, limit: 1000 }));
    const cols = ['student_id', 'name', 'email', 'phone', 'gender', 'department', 'year', 'cgpa', 'city', 'status'];
    const lines = [cols.join(',')].concat(r.data.map(function (row) { return cols.map(function (c) { return '"' + String(row[c]).replace(/"/g, '""') + '"'; }).join(','); }));
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = 'students.csv'; a.click(); URL.revokeObjectURL(url);
    notify('Exported ' + r.data.length + ' records to CSV');
  }

  async function confirmDelete() {
    try { await api('/students/' + toDelete.id, { method: 'DELETE' }); notify('Student deleted'); setToDelete(null); onChanged(); }
    catch (e) { notify(e.message, 'error'); }
  }

  const pg = result ? result.pagination : { total: 0, page: 1, totalPages: 1, limit: limit };
  const from = pg.total === 0 ? 0 : (pg.page - 1) * pg.limit + 1;
  const to = Math.min(pg.total, pg.page * pg.limit);
  const nums = []; for (let i = Math.max(1, pg.page - 2); i <= Math.min(pg.totalPages, pg.page + 2); i++) nums.push(i);
  const th = function (key, label) { return <th className="sortable" onClick={function () { toggleSort(key); }}>{label}{arrow(key)}</th>; };

  return (
    <div>
      <div className="card toolbar">
        <div className="search"><Icon name="search" /><input className="input" placeholder="Search by name, email, ID, phone or city..." value={search} onChange={function (e) { setSearch(e.target.value); }} /></div>
        <select className="select" value={filters.department} onChange={function (e) { setFilters(Object.assign({}, filters, { department: e.target.value })); }}><option value="">All Departments</option>{meta.departments.map(function (d) { return <option key={d}>{d}</option>; })}</select>
        <select className="select" value={filters.year} onChange={function (e) { setFilters(Object.assign({}, filters, { year: e.target.value })); }}><option value="">All Years</option>{meta.years.map(function (y) { return <option key={y} value={y}>Year {y}</option>; })}</select>
        <select className="select" value={filters.status} onChange={function (e) { setFilters(Object.assign({}, filters, { status: e.target.value })); }}><option value="">All Status</option>{meta.statuses.map(function (s) { return <option key={s}>{s}</option>; })}</select>
        <button className="btn" onClick={exportCsv}><Icon name="download" />Export</button>
        <button className="btn primary" onClick={openAdd}><Icon name="plus" />Add Student</button>
      </div>

      <div className="card table-card">
        <div className="table-scroll">
          <table>
            <thead><tr>{th('name', 'Student')}{th('student_id', 'ID')}{th('department', 'Department')}{th('year', 'Year')}{th('cgpa', 'CGPA')}{th('city', 'City')}{th('status', 'Status')}<th>Actions</th></tr></thead>
            <tbody>
              {loading && !result && Array.from({ length: 8 }).map(function (_, i) { return <tr key={i}><td colSpan={8}><div className="skeleton" /></td></tr>; })}
              {result && result.data.map(function (s) {
                return (
                  <tr key={s.id} style={{ opacity: loading ? .55 : 1 }}>
                    <td><div className="who"><Avatar name={s.name} /><div><b>{s.name}</b><small>{s.email}</small></div></div></td>
                    <td style={{ fontWeight: 600, color: 'var(--muted)' }}>{s.student_id}</td>
                    <td><span className="dept">{s.department}</span></td>
                    <td>Year {s.year}</td>
                    <td className="cgpa" style={{ color: s.cgpa >= 8.5 ? 'var(--success)' : s.cgpa >= 7 ? 'var(--text)' : 'var(--warning)' }}>{s.cgpa.toFixed(2)}</td>
                    <td>{s.city}</td>
                    <td><span className={'chip ' + s.status}>{s.status}</span></td>
                    <td><div className="row-actions"><button className="mini" title="Edit" onClick={function () { openEdit(s); }}><Icon name="edit" /></button><button className="mini del" title="Delete" onClick={function () { setToDelete(s); }}><Icon name="trash" /></button></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {result && result.data.length === 0 && <div className="empty"><div className="big">&#128269;</div><b>No students found</b><p>Try changing your search or filters.</p></div>}
        </div>
        <div className="pager">
          <div className="info">Showing {from}-{to} of {pg.total} students</div>
          <div className="pages">
            <select className="select" style={{ minWidth: 100, marginRight: 8 }} value={limit} onChange={function (e) { setLimit(Number(e.target.value)); }}>{[10, 25, 50, 100].map(function (n) { return <option key={n} value={n}>{n} / page</option>; })}</select>
            <button className="pg" disabled={pg.page <= 1} onClick={function () { setPage(pg.page - 1); }}><Icon name="left" /></button>
            {nums.map(function (n) { return <button key={n} className={'pg' + (n === pg.page ? ' on' : '')} onClick={function () { setPage(n); }}>{n}</button>; })}
            <button className="pg" disabled={pg.page >= pg.totalPages} onClick={function () { setPage(pg.page + 1); }}><Icon name="right" /></button>
          </div>
        </div>
      </div>
      {toDelete && <ConfirmModal student={toDelete} onCancel={function () { setToDelete(null); }} onConfirm={confirmDelete} />}
    </div>
  );
}

/* ---------- app shell ---------- */
function App() {
  const [view, setView] = useState('dashboard');
  const [dark, setDark] = useState(function () { return localStorage.getItem('theme') === 'dark'; });
  const [meta, setMeta] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(function () { document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light'); localStorage.setItem('theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(function () { api('/meta').then(setMeta); }, []);

  const notify = useCallback(function (text, type) {
    const id = Date.now() + Math.random();
    setToasts(function (t) { return t.concat([{ id: id, text: text, type: type }]); });
    setTimeout(function () { setToasts(function (t) { return t.filter(function (x) { return x.id !== id; }); }); }, 3200);
  }, []);
  const changed = function () { setRefreshKey(function (k) { return k + 1; }); };

  if (!meta) return <div className="splash">Connecting to server...</div>;

  const titles = { dashboard: ['Dashboard', 'Real-time overview of your institution'], students: ['Students', 'Search, filter and manage every student record'] };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><div className="brand-logo">E</div><div><h1>EduCore</h1><small>Student Management</small></div></div>
        <div className="nav-label">Menu</div>
        <button className={'nav-btn' + (view === 'dashboard' ? ' active' : '')} onClick={function () { setView('dashboard'); }}><Icon name="dashboard" />Dashboard</button>
        <button className={'nav-btn' + (view === 'students' ? ' active' : '')} onClick={function () { setView('students'); }}><Icon name="users" />Students</button>
        <div className="side-foot"><b>Full Stack Project</b>React &middot; Node.js &middot; Express &middot; MySQL<br />Codomax Academy &middot; Week 4</div>
      </aside>
      <main className="main">
        <div className="topbar">
          <div><h2>{titles[view][0]}</h2><p>{titles[view][1]}</p></div>
          <div className="top-actions">
            <button className="btn icon" title="Toggle theme" onClick={function () { setDark(!dark); }}><Icon name={dark ? 'sun' : 'moon'} /></button>
            <button className="btn primary" onClick={function () { setModal({ student: null }); }}><Icon name="plus" />New Student</button>
          </div>
        </div>
        {view === 'dashboard'
          ? <Dashboard refreshKey={refreshKey} />
          : <Students meta={meta} refreshKey={refreshKey} onChanged={changed} notify={notify} openAdd={function () { setModal({ student: null }); }} openEdit={function (s) { setModal({ student: s }); }} />}
      </main>
      {modal && <StudentModal meta={meta} student={modal.student} notify={notify} onClose={function () { setModal(null); }} onSaved={function () { setModal(null); changed(); }} />}
      <Toasts items={toasts} />
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
</script>
</body>
</html>`;

start();
