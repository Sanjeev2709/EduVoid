require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;
const root = __dirname;
fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.mkdirSync(path.join(root, "uploads"), { recursive: true });
const db = new Database(path.join(root, "data", "edavoid.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT DEFAULT 'student', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS resources(id INTEGER PRIMARY KEY, title TEXT NOT NULL, subject TEXT, level TEXT, language TEXT DEFAULT 'English', description TEXT, filename TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS bookmarks(user_id INTEGER, resource_id INTEGER, PRIMARY KEY(user_id, resource_id));
CREATE TABLE IF NOT EXISTS goals(id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT NOT NULL, done INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, user_id INTEGER, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, user_id INTEGER, subject TEXT, message TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
const count = db.prepare("SELECT COUNT(*) n FROM resources").get().n;
if (!count) {
  const add = db.prepare("INSERT INTO resources(title,subject,level,language,description) VALUES(?,?,?,?,?)");
  [
    ["Algebra practice notes","Mathematics","School","English","Sample learning resource. Upload your own approved notes in the admin area."],
    ["Introduction to Python","Computer Science","College","English","Beginner-friendly programming resource."],
    ["அறிவியல் படிப்பு குறிப்புகள்","Science","School","Tamil","தமிழில் மாதிரி படிப்புக் குறிப்புகள்."]
  ].forEach(x => add.run(...x));
}
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: path.join(root, "data") }),
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7*24*60*60*1000 }
}));
app.use(express.static(path.join(root, "public")));
app.use("/api/", rateLimit({ windowMs: 15*60*1000, limit: 300 }));
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(root, "uploads")),
    filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_"))
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /\.(pdf|doc|docx|ppt|pptx|txt)$/i.test(file.originalname))
});
const safeUser = u => u && ({ id:u.id, name:u.name, email:u.email, role:u.role });
function auth(req,res,next){ if(!req.session.userId) return res.status(401).json({error:"Please log in first."}); next(); }
function admin(req,res,next){ const u=db.prepare("SELECT role FROM users WHERE id=?").get(req.session.userId); if(!u || u.role!=="admin") return res.status(403).json({error:"Admin access required."}); next(); }

app.get("/api/health",(req,res)=>res.json({ok:true,app:"EduVoid"}));
app.post("/api/auth/register", async (req,res)=>{
  const {name,email,password}=req.body||{};
  if(!name||!email||!password||password.length<8) return res.status(400).json({error:"Enter your name, email and a password of at least 8 characters."});
  try {
    const hash=await bcrypt.hash(password,12);
    const result=db.prepare("INSERT INTO users(name,email,password) VALUES(?,?,?)").run(name.trim(),email.trim().toLowerCase(),hash);
    req.session.userId=result.lastInsertRowid;
    res.json({user:safeUser(db.prepare("SELECT * FROM users WHERE id=?").get(req.session.userId))});
  } catch(e){ res.status(409).json({error:"That email may already be registered."}); }
});
app.post("/api/auth/login", async (req,res)=>{
  const {email,password}=req.body||{};
  const u=db.prepare("SELECT * FROM users WHERE email=?").get(String(email||"").toLowerCase());
  if(!u || !(await bcrypt.compare(password||"",u.password))) return res.status(401).json({error:"Email or password is incorrect."});
  req.session.userId=u.id; res.json({user:safeUser(u)});
});
app.post("/api/auth/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/auth/me",(req,res)=>res.json({user:safeUser(req.session.userId ? db.prepare("SELECT * FROM users WHERE id=?").get(req.session.userId):null)}));
app.get("/api/resources",(req,res)=>{
  const q="%"+String(req.query.q||"").slice(0,100)+"%";
  const rows=db.prepare("SELECT id,title,subject,level,language,description,filename IS NOT NULL has_file FROM resources WHERE title LIKE ? OR subject LIKE ? OR description LIKE ? ORDER BY id DESC").all(q,q,q);
  res.json({resources:rows});
});
app.get("/api/resources/:id/download",(req,res)=>{
  const r=db.prepare("SELECT * FROM resources WHERE id=?").get(req.params.id);
  if(!r||!r.filename) return res.status(404).json({error:"File not found."});
  res.download(path.join(root,"uploads",r.filename));
});
app.post("/api/admin/resources",auth,admin,upload.single("file"),(req,res)=>{
  const {title,subject,level,language,description}=req.body;
  if(!title) return res.status(400).json({error:"Title is required."});
  const result=db.prepare("INSERT INTO resources(title,subject,level,language,description,filename) VALUES(?,?,?,?,?,?)").run(title,subject||"",level||"",language||"English",description||"",req.file?.filename||null);
  res.json({id:result.lastInsertRowid,ok:true});
});
app.post("/api/bookmarks/:id",auth,(req,res)=>{
  db.prepare("INSERT OR IGNORE INTO bookmarks(user_id,resource_id) VALUES(?,?)").run(req.session.userId,req.params.id); res.json({ok:true});
});
app.get("/api/bookmarks",auth,(req,res)=>res.json({resources:db.prepare("SELECT r.* FROM resources r JOIN bookmarks b ON b.resource_id=r.id WHERE b.user_id=?").all(req.session.userId)}));
app.post("/api/goals",auth,(req,res)=>{
  if(!req.body.title) return res.status(400).json({error:"Goal title required."});
  const r=db.prepare("INSERT INTO goals(user_id,title) VALUES(?,?)").run(req.session.userId,req.body.title); res.json({id:r.lastInsertRowid});
});
app.get("/api/goals",auth,(req,res)=>res.json({goals:db.prepare("SELECT * FROM goals WHERE user_id=? ORDER BY id DESC").all(req.session.userId)}));
app.patch("/api/goals/:id",auth,(req,res)=>{db.prepare("UPDATE goals SET done=? WHERE id=? AND user_id=?").run(req.body.done?1:0,req.params.id,req.session.userId);res.json({ok:true});});
app.get("/api/forum",(req,res)=>res.json({posts:db.prepare("SELECT posts.id,posts.body,posts.created_at,users.name FROM posts JOIN users ON users.id=posts.user_id ORDER BY posts.id DESC LIMIT 50").all()}));
app.post("/api/forum",auth,(req,res)=>{if(!req.body.body)return res.status(400).json({error:"Write a message first."});db.prepare("INSERT INTO posts(user_id,body) VALUES(?,?)").run(req.session.userId,req.body.body.slice(0,2000));res.json({ok:true});});
app.post("/api/support",auth,(req,res)=>{const {subject,message}=req.body||{};if(!subject||!message)return res.status(400).json({error:"Subject and message are required."});db.prepare("INSERT INTO tickets(user_id,subject,message) VALUES(?,?,?)").run(req.session.userId,subject,message);res.json({ok:true});});
app.get("/api/admin/overview",auth,admin,(req,res)=>res.json({
  users:db.prepare("SELECT COUNT(*) n FROM users").get().n,
  resources:db.prepare("SELECT COUNT(*) n FROM resources").get().n,
  tickets:db.prepare("SELECT COUNT(*) n FROM tickets WHERE status='open'").get().n
}));
app.post("/api/ai/chat",auth,async(req,res)=>{
  if(!process.env.AI_API_URL||!process.env.AI_API_KEY||!process.env.AI_MODEL) return res.status(503).json({error:"AI is not configured yet. Add AI_API_URL, AI_API_KEY and AI_MODEL to the server environment."});
  try {
    const response=await fetch(process.env.AI_API_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+process.env.AI_API_KEY},body:JSON.stringify({model:process.env.AI_MODEL,messages:[{role:"system",content:"You are EduVoid, a helpful school and college study assistant. Explain clearly and safely."},{role:"user",content:String(req.body.message||"").slice(0,4000)}]})});
    const data=await response.json(); if(!response.ok) return res.status(502).json({error:"AI provider returned an error."});
    res.json({reply:data.choices?.[0]?.message?.content||"No answer returned."});
  } catch(e){res.status(502).json({error:"Could not reach the AI provider."});}
});
app.get("*",(req,res)=>res.sendFile(path.join(root,"public","index.html")));
app.listen(PORT,()=>console.log(`EduVoid running at http://localhost:${PORT}`));
