import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createSupabaseClient, supabaseUrl, supabaseKey } from './infra/supabase.js';
import { validate, isUUID, nextDue, petRules, healthRules } from './lib/validation.js';

const app = express();
const PORT = process.env.PORT || 3001;

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map(s=>s.trim());
app.disable('x-powered-by');

// Middleware
app.use(helmet());
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
  credentials: false
}));
app.use(express.json({ limit: '256kb' }));

// Rate limiter
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});
app.use(limiter);

function getBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function userClient(token) {
  return createSupabaseClient(token);
}

async function requireAuth(req, res, next) {
  const token = getBearerToken(req);
  if (!token) return res.status(401).json({ error: 'Unauthenticated' });

  const { data: { user }, error } = await createSupabaseClient().auth.getUser(token);
  if (error || !user) return res.status(401).json({ error: 'Unauthenticated' });

  if (!user.email_confirmed_at || user.is_anonymous) return res.status(403).json({error:'Verified email required'});
  res.setHeader('Cache-Control','no-store');
  req.user = user;
  req.token = token;
  req.db = userClient(token);
  next();
}

const authLimiter = rateLimit({windowMs:15*60*1000,max:20,standardHeaders:true,legacyHeaders:false});
app.use('/auth',(req,res,next)=>{res.setHeader('Cache-Control','no-store');next()});
app.param('id',(req,res,next,id)=>isUUID(id)?next():res.status(400).json({error:'Invalid id'}));
function input(req,res,rules,required=[]){try{return validate(req.body,rules,required)}catch(err){res.status(400).json({error:err.message});return null}}
async function ensureProfile(req){const {error}=await req.db.from('users').upsert({id:req.user.id,email:req.user.email},{onConflict:'id',ignoreDuplicates:true});if(error)throw error}
async function ownsPet(req,id){if(!isUUID(id))return false;const {data,error}=await req.db.from('pets').select('id').eq('id',id).eq('user_id',req.user.id).maybeSingle();if(error)throw error;return !!data}
// Health check route
app.get('/health', async (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/ready',async(req,res)=>{try{const {error}=await createSupabaseClient().from('pets').select('id',{head:true}).limit(1);res.status(error?503:200).json({status:error?'unavailable':'ready'})}catch{res.status(503).json({status:'unavailable'})}});
// Auth routes (using Supabase Auth)
// Sign up
app.post('/auth/signup', authLimiter, async (req, res) => {
  const { email, password, captchaToken } = req.body || {};
  if (typeof email !== 'string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 8 || password.length>128 || (captchaToken!==undefined && (typeof captchaToken!=='string'||captchaToken.length>4096))) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { data, error } = await createSupabaseClient().auth.signUp({
      email:email.trim(),
      password,
      ...(captchaToken ? {options:{captchaToken}} : {})
    });

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ data, message: 'Signup successful! Check your email.' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login
app.post('/auth/login', authLimiter, async (req, res) => {
  const { email, password, captchaToken } = req.body || {};
  if (typeof email !== 'string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 1 || password.length>128 || (captchaToken!==undefined && (typeof captchaToken!=='string'||captchaToken.length>4096))) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { data, error } = await createSupabaseClient().auth.signInWithPassword({
      email:email.trim(),
      password,
      ...(captchaToken ? {options:{captchaToken}} : {})
    });

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ data, message: 'Login successful' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get current user
app.get('/auth/me', requireAuth, async (req, res) => {
  res.json({ user: req.user });
});

// Logout
app.post('/auth/logout', requireAuth, async (req, res) => {
  try { const r = await fetch(supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:supabaseKey,Authorization:'Bearer '+req.token},signal:AbortSignal.timeout(10000)}); if(!r.ok)return res.status(502).json({error:'Logout failed'}); res.json({message:'Logged out successfully'}); } catch {res.status(502).json({error:'Logout failed'})}
});

// Pets routes
app.get('/pets', requireAuth, async (req, res) => {
  try {
    const { data: pets, error } = await req.db
      .from('pets')
      .select('*').eq('user_id',req.user.id)
      .eq('status', 'active');

    if (error) return res.status(500).json({ error: 'Request rejected' });
    res.json({ pets });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/pets/:id', requireAuth, async (req, res) => {
  try {
    const { data: pet, error } = await req.db
      .from('pets')
      .select('*').eq('user_id',req.user.id)
      .eq('id', req.params.id)
      .single();

    if (error) return res.status(404).json({ error: 'Pet not found' });
    res.json({ pet });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/pets', requireAuth, async (req, res) => {
  try {
    const petData=input(req,res,petRules,['name','type']); if(!petData)return;
    await ensureProfile(req);

    const { data, error } = await req.db
      .from('pets')
      .insert({
        ...petData,
        user_id: req.user.id,
        status: 'active'
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ pet: data, message: 'Pet cadastrado com sucesso' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.put('/pets/:id', requireAuth, async (req, res) => {
  try {
    const petData=input(req,res,petRules); if(!petData)return;
    if(!Object.keys(petData).length || petData.name===null || petData.type===null)return res.status(400).json({error:'Invalid update'});

    const { data, error } = await req.db
      .from('pets')
      .update({
        ...petData,
        updated_at: new Date().toISOString()
      })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ pet: data, message: 'Pet atualizado com sucesso' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/pets/:id', requireAuth, async (req, res) => {
  try {
    const { error } = await req.db
      .from('pets')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id);

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ message: 'Pet excluído com sucesso' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Health records routes
app.get('/health-records', requireAuth, async (req, res) => {
  try {
    const { petId } = req.query;

    let query = req.db.from('health').select('*');

    if (petId !== undefined) {
      if(!await ownsPet(req,petId))return res.status(404).json({error:'Pet not found'});
      query = query.eq('pet_id', petId);
    } else {
      const { data: pets,error: petsError } = await req.db.from('pets').select('id').eq('user_id', req.user.id);
      if(petsError)throw petsError;
      const petIds = (pets || []).map(p => p.id);
      if(!petIds.length)return res.json(req.path==='/health-records'?{health:[]}:{reminders:[]});
      query = query.in('pet_id', petIds);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: 'Request rejected' });
    res.json({ health: data });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/health-records', requireAuth, async (req, res) => {
  try {
    const {petId}=req.body||{}; const healthData=input(req,res,healthRules);if(!healthData)return;
    if(!await ownsPet(req,petId))return res.status(404).json({error:'Pet not found'});
    await ensureProfile(req);

    const { data, error } = await req.db
      .from('health')
      .insert({
        pet_id: petId,
        ...healthData,
        created_by: req.user.id
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ record: data, message: 'Registro de saúde salvo' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Reminders routes
app.get('/reminders', requireAuth, async (req, res) => {
  try {
    const { petId } = req.query;

    let query = req.db.from('reminders').select('*').eq('is_active', true);

    if (petId !== undefined) {
      if(!await ownsPet(req,petId))return res.status(404).json({error:'Pet not found'});
      query = query.eq('pet_id', petId);
    } else {
      const { data: pets,error: petsError } = await req.db.from('pets').select('id').eq('user_id', req.user.id);
      if(petsError)throw petsError;
      const petIds = (pets || []).map(p => p.id);
      if(!petIds.length)return res.json(req.path==='/health-records'?{health:[]}:{reminders:[]});
      query = query.in('pet_id', petIds);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: 'Request rejected' });
    res.json({ reminders: data });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/reminders', requireAuth, async (req, res) => {
  try {
    const reminder=input(req,res,{petId:isUUID,title:255,description:4000,type:['vaccination','deworming','vet-visit','medication','feeding','grooming','other'],frequency:['one-time','daily','weekly','monthly','yearly']},['petId','title','type']);if(!reminder)return;
    const {petId,title,description,type,frequency='one-time'}=reminder;
    if(frequency===null)return res.status(400).json({error:'Invalid frequency'});
    if(!await ownsPet(req,petId))return res.status(404).json({error:'Pet not found'});

    const { data, error } = await req.db
      .from('reminders')
      .insert({
        pet_id: petId,
        title,
        description,
        type,
        frequency,
        next_due: nextDue(frequency),
        is_active: true
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ reminder: data, message: 'Lembrete criado' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Groups/chats routes
app.get('/groups', requireAuth, async (req, res) => {
  try {
    const { data, error } = await req.db
      .from('groups')
      .select('*, group_members(*)')
      .eq('is_active', true);

    if (error) return res.status(500).json({ error: 'Request rejected' });
    res.json({groups:(data||[]).filter(g=>g.type==='public'||g.admin_id===req.user.id||(g.group_members||[]).some(m=>m.user_id===req.user.id)).map(g=>({...g,group_members:(g.group_members||[]).filter(m=>m.user_id===req.user.id||g.admin_id===req.user.id)}))});
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/groups', requireAuth, async (req, res) => {
  try {
    const group=input(req,res,{name:255,description:4000,type:['public','private']},['name']);if(!group)return;
    const {name,description,type='public'}=group;if(type===null)return res.status(400).json({error:'Invalid group type'});
    await ensureProfile(req);

    const { data, error } = await req.db
      .from('groups')
      .insert({
        name,
        description,
        type,
        admin_id: req.user.id,
        is_active: true
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: 'Request rejected' });

    const {error:memberError}=await req.db.from('group_members').insert({
      group_id: data.id,
      user_id: req.user.id,
      role: 'admin'
    });

    if(memberError)return res.status(500).json({error:'Group created but membership failed; contact support',group:data});
    res.json({ group: data, message: 'Grupo criado' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Lost pets routes
app.get('/lost-pets', requireAuth, async (req, res) => {
  try {
    const { status } = req.query;

    let query = req.db.from('lost_pets').select('*');

    if (status !== undefined) {
      if(!['active','found','resolved'].includes(status))return res.status(400).json({error:'Invalid status'});
      query = query.eq('status', status);
      if(status!=='active')query=query.eq('user_id',req.user.id);
    } else {
      query = query.eq('user_id', req.user.id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: 'Request rejected' });
    res.json({ lostPets: data });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/lost-pets', requireAuth, async (req, res) => {
  try {
    const alert=input(req,res,{title:255,description:4000,kind:50,lat:v=>typeof v==='number'&&v>=-90&&v<=90,lon:v=>typeof v==='number'&&v>=-180&&v<=180,address:500,phone:50,petId:isUUID,image:v=>typeof v==='string'&&v.length<=2048&&/^https:\/\//i.test(v)},['title','kind']);if(!alert)return;
    const {title,description,kind,lat,lon,address,phone,petId,image}=alert;
    if(petId&&!await ownsPet(req,petId))return res.status(404).json({error:'Pet not found'});
    await ensureProfile(req);

    const { data, error } = await req.db
      .from('lost_pets')
      .insert({
        user_id: req.user.id,
        pet_id: petId,
        title,
        description,
        kind,
        lat,
        lon,
        address,
        phone,
        status: 'active',
        image_url: image
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: 'Request rejected' });
    res.json({ lostPet: data, message: 'Aviso de pet perdido publicado' });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Export data route
app.get('/export', requireAuth, async (req, res) => {
  try {
    const { data: pets, error: petsError } = await req.db
      .from('pets')
      .select('*')
      .eq('user_id', req.user.id);

    if (petsError) return res.status(500).json({ error: 'Export failed' });

    const petIds = (pets || []).map(p => p.id);

    const [health, reminders, groups, lostPets] = await Promise.all([
      petIds.length
        ? req.db.from('health').select('*').in('pet_id', petIds)
        : Promise.resolve({ data: [] }),
      petIds.length
        ? req.db.from('reminders').select('*').in('pet_id', petIds)
        : Promise.resolve({ data: [] }),
      req.db.from('groups').select('*, group_members(user_id)').eq('is_active', true),
      req.db.from('lost_pets').select('*').eq('user_id', req.user.id)
    ]);

    if([health,reminders,groups,lostPets].some(r=>r.error))return res.status(500).json({error:'Export failed'});
    const backup = {
      userId: req.user.id,
      exportedAt: new Date().toISOString(),
      pets: pets || [],
      healthRecords: health?.data || [],
      reminders: reminders?.data || [],
      groups: (groups?.data||[]).filter(g=>g.admin_id===req.user.id||(g.group_members||[]).some(m=>m.user_id===req.user.id)).map(({group_members,...g})=>g),
      lostPets: lostPets?.data || []
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="petlink-backup-${new Date().toISOString().slice(0,10)}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.use((req,res)=>res.status(404).json({error:'Not found'}));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.status(err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:500).json({error:'Request failed'})});
app.listen(PORT, () => {
  console.log(`PetLink API running on port ${PORT}`);
});

export default app;
