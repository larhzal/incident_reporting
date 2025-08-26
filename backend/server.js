const express = require("express");
const mysql = require("mysql");
const cors = require("cors");
const bodyParser = require("body-parser");

const app = express();
const PORT = 5000; // backend port

const multer = require("multer");
const jwt = require("jsonwebtoken");

const JWT_SECRET = "8f7b2e7a9c1d44b3afc92a4e19c0f13d9e0c6bfae6c4d7a1f5e8b0a2f4c7e3d1";


// Configure storage (you can change the folder & filename rules)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/"); // files will be stored in 'uploads' folder
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname); // unique filename
  }
});

// Initialize multer
const upload = multer({ storage: storage });

// Middleware
app.use(cors());
app.use(bodyParser.json());

// MySQL Connection
const db = mysql.createConnection({
  host: "localhost",
  user: "root",  // default XAMPP user
  password: "",  // default is empty in XAMPP
  database: "incidents" // your DB name
});

db.connect(err => {
  if (err) {
    console.error("DB connection failed: " + err.stack);
    return;
  }
  console.log("Connected to MySQL");
});

// Routes
app.get("/", (req, res) => {
  res.send("Backend is running!");
});

// app.post("/login", (req, res) => {
//   const { username, password } = req.body;

//   const sql = "SELECT * FROM users WHERE username = ? AND password = ?";
//   db.query(sql, [username, password], (err, results) => {
//     if (err) return res.status(500).json({ error: "Database error" });

//     if (results.length > 0) {
//       const user = results[0];
//       // send role and user info to frontend
//       res.json({ message: "Login successful", role: user.role, userId: user.id });
//     } else {
//       res.status(401).json({ error: "Nom d’utilisateur ou mot de passe incorrect" });
//     }
//   });
// });


// Example: Get all incidents
app.get("/incidents", (req, res) => {
  db.query("SELECT * FROM incidents", (err, results) => {
    if (err) throw err;
    res.json(results);
  });
});

app.get("/projects", (req, res) => {
  db.query("SELECT * FROM projects", (err, results) => {
    if (err) {
      console.error(err);
      res.status(500).json({ error: "Database error" });
      return;
    }
    res.json(results);
  });
});

app.get("/users", (req, res) => {
  db.query("SELECT id, first_name, last_name FROM users WHERE role = 'worker'", (err, results) => {
    if (err) {
      console.error(err);
      res.status(500).json({ error: "Database error" });
      return;
    }
    res.json(results);
  });
});

app.get("/projects", (req, res) => {
  db.query("SELECT id, name FROM projects", (err, results) => {
    if (err) {
      console.error(err);
      res.status(500).json({ error: "Database error" });
      return;
    }
    res.json(results);
  });
});

app.get("/incident_reports", (req, res) => {
  db.query("SELECT * FROM incident_reports", (err, results) => {
    if (err) {
      console.error(err);
      res.status(500).json({ error: "Database error" });
      return;
    }
    res.json(results);
  });
});

app.post("/incident_reports", upload.array("files"), (req, res) => {
  const { reporter_id, project_id, incident_type, date_reported, severity, description } = req.body;

  // Step 1: Insert into incident_reports
  const sqlIncident = `
      INSERT INTO incident_reports 
        (type, date_reported, severity, description, reporter_id, project_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `;

  db.query(
    sqlIncident,
    [incident_type, date_reported, severity, description, reporter_id, project_id],
    (err, result) => {
      if (err) {
        console.error("Error inserting incident:", err);
        return res.status(500).json({ error: "Failed to insert incident" });
      }

      const incidentId = result.insertId;

      // Step 2: Insert uploaded files (if any) into incident_files
      if (req.files.length > 0) {
        const sqlFiles = `
            INSERT INTO incident_files (incident_id, file_path, file_name, file_type, uploaded_at)
            VALUES ?
          `;

        const values = req.files.map(file => [
          incidentId,
          file.path,
          file.filename,
          file.mimetype,
          new Date()
        ]);

        db.query(sqlFiles, [values], (err2) => {
          if (err2) {
            console.error("Error inserting files:", err2);
            return res.status(500).json({ error: "Failed to insert files" });
          }

          res.json({ message: "Incident and files saved ✅", incidentId });
        });
      } else {
        res.json({ message: "Incident saved ✅ (no files)", incidentId });
      }
    }
  );
});

app.get("/reports_reporters", (req, res) => {
  const query = `
      SELECT 
    ir.id AS report_id,
    ir.type,
    ir.severity,
    ir.status AS project_status,
    DATE_FORMAT(ir.date_reported, '%d/%m/%Y') AS date_reported,
    ir.description,
    p.name AS project_name,
    p.location,
    u.username AS reporter_name
    FROM incident_reports ir, projects p, users u 
    WHERE ir.project_id = p.id
    AND ir.reporter_id = u.id
    ORDER BY ir.date_reported DESC;
    `;

  db.query(query, (err, results) => {
    if (err) {
      console.error("Error fetching incident reports:", err);
      return res.status(500).json({ error: "Database error" });
    }
    res.json(results);
  });
});

// Login endpoint
app.post("/login", (req, res) => {
  const { username, password } = req.body;

  const sql = "SELECT * FROM users WHERE username = ? AND password = ?";
  db.query(sql, [username, password], (err, results) => {
    if (err) return res.status(500).json({ error: "Database error" });

    if (results.length > 0) {
      const user = results[0];
      // create token
      const token = jwt.sign({ userId: user.id, role: user.role }, JWT_SECRET, { expiresIn: "2h" });
      res.json({ token, role: user.role });
    } else {
      res.status(401).json({ error: "Nom d’utilisateur ou mot de passe incorrect" });
    }
  });
});

// Middleware to protect routes
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <token>
  if (!token) return res.sendStatus(401);

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user; // user info available in req.user
    next();
  });
}

// Example of protected route
app.get("/worker-data", authenticateToken, (req, res) => {
  if (req.user.role !== "worker") return res.sendStatus(403);
  res.json({ message: "Only workers can see this data" });
});








// router.get('/detailed', async (req, res) => {
//   try {
//     const query = `
//       SELECT 
//         ir.*,
//         u.first_name as reporter_first_name,
//         u.last_name as reporter_last_name,
//         p.name as project_name,
//         p.location as project_location,
//         supervisor.first_name as supervisor_first_name,
//         supervisor.last_name as supervisor_last_name
//       FROM incident_reports ir
//       LEFT JOIN users u ON ir.reporter_id = u.id
//       LEFT JOIN projects p ON ir.project_id = p.id
//       LEFT JOIN users supervisor ON p.supervisor_id = supervisor.id
//       ORDER BY ir.date_reported DESC
//     `;
    
//     const incidents = await db.query(query);
//     res.json(incidents);
//   } catch (error) {
//     console.error('Error fetching incidents:', error);
//     res.status(500).json({ error: 'Failed to fetch incidents' });
//   }
// });

// // GET /api/incidents - Fetch all incidents
// router.get('/', async (req, res) => {
//   try {
//     const query = 'SELECT * FROM incident_reports ORDER BY date_reported DESC';
//     const incidents = await db.query(query);
//     res.json(incidents);
//   } catch (error) {
//     console.error('Error fetching incidents:', error);
//     res.status(500).json({ error: 'Failed to fetch incidents' });
//   }
// });

// // GET /api/incidents/:id - Fetch single incident
// router.get('/:id', async (req, res) => {
//   try {
//     const { id } = req.params;
//     const query = `
//       SELECT 
//         ir.*,
//         u.first_name as reporter_first_name,
//         u.last_name as reporter_last_name,
//         u.username as reporter_username,
//         p.name as project_name,
//         p.location as project_location,
//         supervisor.first_name as supervisor_first_name,
//         supervisor.last_name as supervisor_last_name
//       FROM incident_reports ir
//       LEFT JOIN users u ON ir.reporter_id = u.id
//       LEFT JOIN projects p ON ir.project_id = p.id
//       LEFT JOIN users supervisor ON p.supervisor_id = supervisor.id
//       WHERE ir.id = ?
//     `;
    
//     const incident = await db.query(query, [id]);
    
//     if (incident.length === 0) {
//       return res.status(404).json({ error: 'Incident not found' });
//     }
    
//     res.json(incident[0]);
//   } catch (error) {
//     console.error('Error fetching incident:', error);
//     res.status(500).json({ error: 'Failed to fetch incident' });
//   }
// });

// // POST /api/incidents - Create new incident
// router.post('/', async (req, res) => {
//   try {
//     const { type, severity, description, reporter_id, project_id } = req.body;
    
//     const query = `
//       INSERT INTO incident_reports (type, date_reported, severity, description, reporter_id, project_id, status)
//       VALUES (?, NOW(), ?, ?, ?, ?, 'open')
//     `;
    
//     const result = await db.query(query, [type, severity, description, reporter_id, project_id]);
    
//     res.status(201).json({
//       id: result.insertId,
//       message: 'Incident created successfully'
//     });
//   } catch (error) {
//     console.error('Error creating incident:', error);
//     res.status(500).json({ error: 'Failed to create incident' });
//   }
// });

// // PUT /api/incidents/:id/status - Update incident status
// router.put('/:id/status', async (req, res) => {
//   try {
//     const { id } = req.params;
//     const { status } = req.body;
    
//     const query = 'UPDATE incident_reports SET status = ? WHERE id = ?';
//     const result = await db.query(query, [status, id]);
    
//     if (result.affectedRows === 0) {
//       return res.status(404).json({ error: 'Incident not found' });
//     }
    
//     res.json({ message: 'Incident status updated successfully' });
//   } catch (error) {
//     console.error('Error updating incident status:', error);
//     res.status(500).json({ error: 'Failed to update incident status' });
//   }
// });

// module.exports = router;

// // routes/projects.js



// // GET /api/projects - Fetch all projects
// router.get('/', async (req, res) => {
//   try {
//     const query = `
//       SELECT 
//         p.*,
//         u.first_name as supervisor_first_name,
//         u.last_name as supervisor_last_name
//       FROM projects p
//       LEFT JOIN users u ON p.supervisor_id = u.id
//       ORDER BY p.name
//     `;
    
//     const projects = await db.query(query);
//     res.json(projects);
//   } catch (error) {
//     console.error('Error fetching projects:', error);
//     res.status(500).json({ error: 'Failed to fetch projects' });
//   }
// });

// // GET /api/projects/:id - Fetch single project
// router.get('/:id', async (req, res) => {
//   try {
//     const { id } = req.params;
//     const query = `
//       SELECT 
//         p.*,
//         u.first_name as supervisor_first_name,
//         u.last_name as supervisor_last_name,
//         u.username as supervisor_username,
//         u.role as supervisor_role
//       FROM projects p
//       LEFT JOIN users u ON p.supervisor_id = u.id
//       WHERE p.id = ?
//     `;
    
//     const project = await db.query(query, [id]);
    
//     if (project.length === 0) {
//       return res.status(404).json({ error: 'Project not found' });
//     }
    
//     res.json(project[0]);
//   } catch (error) {
//     console.error('Error fetching project:', error);
//     res.status(500).json({ error: 'Failed to fetch project' });
//   }
// });







// Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

