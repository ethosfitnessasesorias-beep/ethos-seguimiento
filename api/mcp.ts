// Conector de Claude (servidor MCP remoto, solo lectura) con su propio inicio de sesión OAuth.
//
// Claude se conecta a  https://<app>/api/mcp  y, la primera vez, abre una página donde el
// entrenador entra con su cuenta de ETHOS. A partir de ahí Claude puede CONSULTAR (nunca
// cambiar) los datos de los clientes: historial de entrenos y métricas, formularios y
// cumplimiento de agenda. Un entrenador ve lo mismo que en la app.
//
// Sin tablas nuevas: los identificadores de cliente OAuth, los códigos y los tokens van
// firmados (HMAC) con una clave derivada de la del servidor. Para cortar el acceso, el
// entrenador pulsa «Desconectar» en Ajustes (guarda mcp_revoked_before en su cuenta).
//
// Rutas (vercel.json las reescribe a esta función):
//   /.well-known/oauth-protected-resource[/api/mcp]  → metadatos del recurso
//   /.well-known/oauth-authorization-server          → metadatos del servidor de autorización
//   /oauth/register  /oauth/authorize  /oauth/token   → registro, inicio de sesión y tokens
//   /api/mcp                                          → el propio servidor MCP (JSON-RPC por POST)
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { buildHistorial } from '../src/lib/exportCore.js'

declare const process: { env: Record<string, string | undefined> }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const Buffer: any
export const config = { maxDuration: 60 }

interface Req { method?: string; headers: Record<string, string | string[] | undefined>; url?: string; query?: Record<string, string | string[]>; body?: unknown }
interface Res { status: (n: number) => Res; json: (b: unknown) => void; send: (b: string) => void; setHeader: (k: string, v: string) => void; end: () => void }

const ACCESS_TTL = 60 * 60 // 1 h
const REFRESH_TTL = 60 * 60 * 24 * 30 // 30 días
const CODE_TTL = 5 * 60
const SCOPE = 'ethos:lectura'
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

// ---------- utilidades ----------
const h = (req: Req, k: string) => { const v = req.headers[k.toLowerCase()]; return Array.isArray(v) ? v[0] : v }
function origin(req: Req): string {
  const host = h(req, 'x-forwarded-host') ?? h(req, 'host') ?? 'localhost'
  const proto = h(req, 'x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')
  return `${proto.split(',')[0]}://${host.split(',')[0]}`
}
function query(req: Req): Record<string, string> {
  const out: Record<string, string> = {}
  try { new URL(req.url ?? '/', 'http://x').searchParams.forEach((v, k) => { out[k] = v }) } catch { /* nada */ }
  for (const [k, v] of Object.entries(req.query ?? {})) if (out[k] == null) out[k] = Array.isArray(v) ? v[0] : v
  return out
}
function body(req: Req): Record<string, unknown> {
  const b = req.body
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return b as Record<string, unknown>
  const s = Buffer.isBuffer(b) ? (b as { toString: (e: string) => string }).toString('utf8') : typeof b === 'string' ? b : ''
  if (!s) return {}
  try { return JSON.parse(s) } catch { /* puede ser un formulario */ }
  return Object.fromEntries(new URLSearchParams(s))
}
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const now = () => Math.floor(Date.now() / 1000)
function cors(res: Res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, DELETE')
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, Mcp-Session-Id')
}

// ---------- firmas (sin estado en BD) ----------
function key(): string {
  const base = process.env.MCP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!base) throw new Error('Falta la clave del servidor.')
  return createHmac('sha256', base).update('ethos-mcp-v1').digest('hex')
}
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url')
function sign(payload: Record<string, unknown>): string {
  const p = b64(JSON.stringify(payload))
  return `${p}.${createHmac('sha256', key()).update(p).digest('base64url')}`
}
function verify<T extends Record<string, unknown>>(tok: string, type: string): T | null {
  const [p, s] = (tok ?? '').split('.')
  if (!p || !s) return null
  const good = createHmac('sha256', key()).update(p).digest()
  const got = Buffer.from(s, 'base64url')
  if (got.length !== good.length || !timingSafeEqual(got, good)) return null
  try {
    const o = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as T & { t?: string; exp?: number }
    if (o.t !== type) return null
    if (o.exp && o.exp < now()) return null
    return o
  } catch { return null }
}

// Solo se aceptan las direcciones de vuelta de Claude (y localhost, para pruebas).
function redirectAllowed(u: string): boolean {
  try {
    const x = new URL(u)
    if ((x.hostname === 'localhost' || x.hostname === '127.0.0.1') && (x.protocol === 'http:' || x.protocol === 'https:')) return true
    if (x.protocol !== 'https:') return false
    return ['claude.ai', 'claude.com', 'anthropic.com'].some((d) => x.hostname === d || x.hostname.endsWith('.' + d))
  } catch { return false }
}

// ---------- metadatos ----------
function prm(o: string) {
  return { resource: `${o}/api/mcp`, authorization_servers: [o], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'ETHOS GYM (solo lectura)' }
}
function asm(o: string) {
  return {
    issuer: o,
    authorization_endpoint: `${o}/oauth/authorize`,
    token_endpoint: `${o}/oauth/token`,
    registration_endpoint: `${o}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE],
  }
}

// ---------- registro dinámico de clientes ----------
function register(req: Req, res: Res) {
  const b = body(req)
  const uris = Array.isArray(b.redirect_uris) ? (b.redirect_uris as unknown[]).map(str).filter(Boolean) : []
  if (!uris.length) return res.status(400).json({ error: 'invalid_redirect_uri', error_description: 'Falta redirect_uris.' })
  const bad = uris.find((u) => !redirectAllowed(u))
  if (bad) return res.status(400).json({ error: 'invalid_redirect_uri', error_description: `Dirección de vuelta no permitida: ${bad}` })
  const name = str(b.client_name).slice(0, 80) || 'Claude'
  const iat = now()
  const client_id = sign({ t: 'cli', r: uris, n: name, iat })
  return res.status(201).json({
    client_id, client_id_issued_at: iat, client_name: name, redirect_uris: uris,
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE,
  })
}

// ---------- página de inicio de sesión ----------
function page(title: string, inner: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#080808;color:#f5f5f5;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px}
.c{width:100%;max-width:380px;background:#111;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:26px 22px}
h1{font-size:20px;margin:0 0 6px}p{font-size:13.5px;line-height:1.55;color:rgba(245,245,245,.7);margin:8px 0}
label{display:block;font-size:12px;color:rgba(245,245,245,.6);margin-top:14px}input{width:100%;box-sizing:border-box;margin-top:6px;background:#1a1a1a;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:12px;color:#f5f5f5;font-size:15px}
button,.b{display:block;width:100%;box-sizing:border-box;margin-top:18px;background:#db1809;color:#fff;border:0;border-radius:11px;padding:13px;font-size:15px;font-weight:700;text-align:center;text-decoration:none;cursor:pointer}
ul{font-size:13px;color:rgba(245,245,245,.75);padding-left:18px;line-height:1.6}.e{color:#f5a99f;font-size:13px}.k{font-size:11px;letter-spacing:2px;color:#db1809;font-weight:800}</style></head>
<body><div class="c"><div class="k">ETHOS GYM</div>${inner}</div></body></html>`
}
function sendHtml(res: Res, code: number, html: string) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('X-Frame-Options', 'DENY')
  res.status(code).send(html)
}

type AuthParams = { cid: string; ru: string; cc: string; st: string; rs: string; cn: string }
function authParams(q: Record<string, string>): AuthParams | string {
  if (q.response_type !== 'code') return 'Tipo de respuesta no admitido.'
  const cli = verify<{ r: string[]; n: string }>(q.client_id, 'cli')
  if (!cli) return 'Cliente de conexión desconocido. Vuelve a añadir el conector en Claude.'
  if (!q.redirect_uri || !cli.r.includes(q.redirect_uri)) return 'Dirección de vuelta no registrada.'
  if (!q.code_challenge || q.code_challenge_method !== 'S256') return 'Falta la verificación PKCE (S256).'
  return { cid: q.client_id, ru: q.redirect_uri, cc: q.code_challenge, st: q.state ?? '', rs: q.resource ?? '', cn: cli.n }
}
function loginForm(a: AuthParams, err?: string, email = ''): string {
  const f = sign({ t: 'frm', ...a, exp: now() + 15 * 60 })
  return page('Conectar Claude con ETHOS', `<h1>Conectar ${esc(a.cn)} con ETHOS</h1>
<p>${esc(a.cn)} podrá <b>consultar</b> los datos de tus clientes para ayudarte con planificaciones e informes:</p>
<ul><li>Entrenos y métricas (peso, perímetros, pasos)</li><li>Formularios y reportes</li><li>Cumplimiento de la agenda</li></ul>
<p>No podrá cambiar nada en la app. Puedes desconectarlo cuando quieras desde Ajustes.</p>
${err ? `<p class="e">${esc(err)}</p>` : ''}
<form method="post" action="/oauth/authorize"><input type="hidden" name="f" value="${esc(f)}">
<label>Email de tu cuenta de entrenador<input name="email" type="email" autocomplete="username" required value="${esc(email)}"></label>
<label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
<button type="submit">Permitir acceso</button></form>`)
}

async function authorize(req: Req, res: Res, sb: SupabaseClient) {
  if (req.method === 'GET') {
    const a = authParams(query(req))
    if (typeof a === 'string') return sendHtml(res, 400, page('Error', `<h1>No se puede conectar</h1><p class="e">${esc(a)}</p>`))
    return sendHtml(res, 200, loginForm(a))
  }
  const b = body(req)
  const a = verify<AuthParams & { exp: number }>(str(b.f), 'frm')
  if (!a) return sendHtml(res, 400, page('Error', '<h1>La página ha caducado</h1><p>Vuelve a Claude y pulsa de nuevo en conectar.</p>'))
  const email = str(b.email).trim().toLowerCase()
  const password = str(b.password)
  // Se comprueba la contraseña con Supabase y se cierra esa sesión enseguida.
  // (Conexión aparte: iniciar sesión cambia la identidad del cliente de Supabase.)
  const login = createClient(process.env.SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: si, error } = await login.auth.signInWithPassword({ email, password })
  if (error || !si.user) { await new Promise((r) => setTimeout(r, 800)); return sendHtml(res, 401, loginForm(a, 'Email o contraseña incorrectos.', email)) }
  if (si.session) await sb.auth.admin.signOut(si.session.access_token).catch(() => {})
  const { data: prof } = await sb.from('profiles').select('role, status').eq('id', si.user.id).maybeSingle()
  if (prof?.role !== 'trainer' || (prof.status ?? 'active') !== 'active') return sendHtml(res, 403, loginForm(a, 'Solo las cuentas de entrenador pueden conectar Claude.', email))
  const code = sign({ t: 'cod', sub: si.user.id, cid: a.cid, ru: a.ru, cc: a.cc, rs: a.rs, exp: now() + CODE_TTL })
  const back = new URL(a.ru)
  back.searchParams.set('code', code)
  if (a.st) back.searchParams.set('state', a.st)
  back.searchParams.set('iss', origin(req))
  const href = back.toString()
  // Vuelta a Claude sin redirección HTTP (la política de seguridad de la app no deja
  // que un formulario redirija a otro dominio): actualización automática + enlace.
  return sendHtml(res, 200, page('Conectado', `<meta http-equiv="refresh" content="0;url=${esc(href)}">
<h1>¡Conectado!</h1><p>Volviendo a ${esc(a.cn)}…</p><a class="b" href="${esc(href)}">Continuar</a>`))
}

// ---------- tokens ----------
function tokenErr(res: Res, error: string, desc: string, code = 400) { return res.status(code).json({ error, error_description: desc }) }
function issue(res: Res, sub: string, cid: string, rs: string) {
  const iat = now()
  return res.status(200).json({
    access_token: sign({ t: 'acc', sub, cid, rs, iat, exp: iat + ACCESS_TTL }),
    token_type: 'Bearer',
    expires_in: ACCESS_TTL,
    refresh_token: sign({ t: 'ref', sub, cid, rs, iat, exp: iat + REFRESH_TTL }),
    scope: SCOPE,
  })
}
async function token(req: Req, res: Res, sb: SupabaseClient) {
  res.setHeader('Cache-Control', 'no-store')
  const b = body(req)
  const gt = str(b.grant_type)
  if (gt === 'authorization_code') {
    const c = verify<{ sub: string; cid: string; ru: string; cc: string; rs: string }>(str(b.code), 'cod')
    if (!c) return tokenErr(res, 'invalid_grant', 'Código no válido o caducado.')
    if (b.client_id && str(b.client_id) !== c.cid) return tokenErr(res, 'invalid_grant', 'El código es de otro cliente.')
    if (b.redirect_uri && str(b.redirect_uri) !== c.ru) return tokenErr(res, 'invalid_grant', 'Dirección de vuelta distinta.')
    const ver = str(b.code_verifier)
    if (!ver || createHash('sha256').update(ver).digest('base64url') !== c.cc) return tokenErr(res, 'invalid_grant', 'Verificación PKCE incorrecta.')
    if (!(await trainerOk(sb, c.sub, 0))) return tokenErr(res, 'invalid_grant', 'La cuenta ya no tiene acceso.')
    return issue(res, c.sub, c.cid, c.rs || str(b.resource))
  }
  if (gt === 'refresh_token') {
    const r = verify<{ sub: string; cid: string; rs: string; iat: number }>(str(b.refresh_token), 'ref')
    if (!r) return tokenErr(res, 'invalid_grant', 'Sesión caducada. Vuelve a conectar.')
    if (!(await trainerOk(sb, r.sub, r.iat))) return tokenErr(res, 'invalid_grant', 'Acceso retirado. Vuelve a conectar.')
    return issue(res, r.sub, r.cid, r.rs)
  }
  return tokenErr(res, 'unsupported_grant_type', 'Tipo de concesión no admitido.')
}

/** ¿Sigue siendo un entrenador activo y no ha desconectado Claude después de emitir el token? */
async function trainerOk(sb: SupabaseClient, sub: string, iat: number): Promise<boolean> {
  const [{ data: prof }, { data: u }] = await Promise.all([
    sb.from('profiles').select('role, status').eq('id', sub).maybeSingle(),
    sb.auth.admin.getUserById(sub),
  ])
  if (prof?.role !== 'trainer' || (prof.status ?? 'active') !== 'active' || !u.user) return false
  const revoked = Number((u.user.user_metadata as Record<string, unknown> | null)?.mcp_revoked_before ?? 0)
  return !(iat && revoked && iat * 1000 < revoked)
}

// ---------- herramientas (solo lectura) ----------
const TOOLS = [
  {
    name: 'listar_clientes',
    title: 'Listar clientes',
    description: 'Lista los clientes de ETHOS GYM con su estado, plan, fecha de inicio, objetivo y si tienen rutina activa. Úsala para encontrar a un cliente por su nombre antes de consultar sus datos.',
    inputSchema: { type: 'object', properties: { buscar: { type: 'string', description: 'Parte del nombre (opcional).' }, incluir_inactivos: { type: 'boolean', description: 'Incluir clientes dados de baja (por defecto no).' } } },
  },
  {
    name: 'historial_cliente',
    title: 'Historial de entrenos y métricas',
    description: 'Historial completo de un cliente en Markdown: perfil, resumen, progreso por ejercicio (1RM estimado), rutina activa, todas las sesiones serie a serie (kg, reps, RIR/RPE, drops, notas), peso con media semanal, perímetros, composición estimada y pasos. Opcionalmente solo desde una fecha.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string', description: 'Nombre (o parte) o id del cliente.' }, desde: { type: 'string', description: 'Fecha AAAA-MM-DD (opcional). Sin ella, todo el historial.' } }, required: ['cliente'] },
  },
  {
    name: 'formularios_cliente',
    title: 'Formularios y reportes',
    description: 'Respuestas del cliente a sus formularios (reporte semanal, cambio de planificación, registro nutricional, encuestas y formularios propios), con cada pregunta y respuesta y si el entrenador lo ha revisado.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string', description: 'Nombre (o parte) o id del cliente.' }, desde: { type: 'string', description: 'Fecha AAAA-MM-DD (opcional).' }, tipo: { type: 'string', description: 'Tipo de formulario (opcional): reporte, cambio, nutricion, encuesta…' } }, required: ['cliente'] },
  },
  {
    name: 'cumplimiento_cliente',
    title: 'Cumplimiento de la agenda',
    description: 'Cumplimiento de la agenda del cliente: porcentaje por semana y por tipo de tarea (entrenos, pesajes, perímetros, fotos, pasos, reportes, vídeos…) y lista de tareas no hechas. Por defecto las últimas 8 semanas.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string', description: 'Nombre (o parte) o id del cliente.' }, desde: { type: 'string', description: 'Fecha AAAA-MM-DD (opcional).' }, hasta: { type: 'string', description: 'Fecha AAAA-MM-DD (opcional, por defecto hoy).' } }, required: ['cliente'] },
  },
].map((t) => ({ ...t, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }))

const TYPE_LABEL: Record<string, string> = {
  entreno: 'Entrenamiento', cardio: 'Cardio', habito: 'Hábito', peso: 'Pesaje', perimetros: 'Perímetros', fotos: 'Fotos', pasos: 'Pasos',
  nutricion: 'Registro nutricional', reporte: 'Reporte', cambio: 'Cambio de planificación', encuesta: 'Encuesta', video: 'Vídeos al coach', comida: 'Foto de comida', llamada: 'Llamada', revision: 'Revisión',
}
const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
const madridToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const mondayOf = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); return addDays(iso, -((d.getUTCDay() + 6) % 7)) }
const cell = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ').trim()
const mdTable = (head: string[], rows: unknown[][]) => (rows.length ? [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n') : '_Sin registros._')

/** Encuentra a un cliente por id o por nombre. Si hay varios, devuelve la lista para elegir. */
async function findClient(sb: SupabaseClient, q: string): Promise<{ id: string; name: string } | string> {
  const s = (q ?? '').trim()
  if (!s) return 'Indica el nombre del cliente.'
  if (/^[0-9a-f-]{36}$/i.test(s)) {
    const { data } = await sb.from('profiles').select('id, full_name').eq('id', s).eq('role', 'client').maybeSingle()
    return data ? { id: data.id as string, name: (data.full_name as string) ?? 'Cliente' } : 'No hay ningún cliente con ese id.'
  }
  const { data } = await sb.from('profiles').select('id, full_name, status').eq('role', 'client').ilike('full_name', `%${s.replace(/[%_,()]/g, ' ')}%`).limit(20)
  const rows = (data ?? []) as { id: string; full_name: string | null; status: string | null }[]
  if (!rows.length) return `No encuentro ningún cliente que se llame «${s}». Usa listar_clientes para ver los nombres.`
  const exact = rows.filter((r) => (r.full_name ?? '').trim().toLowerCase() === s.toLowerCase())
  const pick = exact.length === 1 ? exact : rows.length === 1 ? rows : null
  if (pick) return { id: pick[0].id, name: pick[0].full_name ?? 'Cliente' }
  return `Hay varios clientes que coinciden con «${s}». Repite la consulta con el nombre completo o con el id:\n\n${mdTable(['Nombre', 'Estado', 'id'], rows.map((r) => [r.full_name, r.status ?? 'active', r.id]))}`
}

async function runTool(sb: SupabaseClient, name: string, args: Record<string, unknown>): Promise<string> {
  if (name === 'listar_clientes') {
    let q = sb.from('profiles').select('id, full_name, status, plan, start_date, created_at, main_goal, trainer_id').eq('role', 'client').order('full_name')
    if (!args.incluir_inactivos) q = q.or('status.is.null,status.eq.active')
    if (str(args.buscar).trim()) q = q.ilike('full_name', `%${str(args.buscar).trim().replace(/[%_,()]/g, ' ')}%`)
    const { data, error } = await q.limit(500)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as Record<string, string | null>[]
    const ids = rows.map((r) => r.id as string)
    const trainerIds = Array.from(new Set(rows.map((r) => r.trainer_id).filter(Boolean))) as string[]
    const [{ data: act }, { data: trs }] = await Promise.all([
      ids.length ? sb.from('routines').select('client_id, name').eq('status', 'active').in('client_id', ids) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      trainerIds.length ? sb.from('profiles').select('id, full_name').in('id', trainerIds) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ])
    const routine = new Map((act ?? []).map((r) => [r.client_id as string, r.name as string]))
    const trainer = new Map((trs ?? []).map((t) => [t.id as string, t.full_name as string]))
    return `${rows.length} clientes.\n\n` + mdTable(['Nombre', 'Estado', 'Plan', 'Desde', 'Objetivo', 'Rutina activa', 'Entrenador', 'id'],
      rows.map((r) => [r.full_name, r.status ?? 'active', r.plan, r.start_date ?? (r.created_at ?? '').slice(0, 10), r.main_goal, routine.get(r.id as string) ?? '—', trainer.get(r.trainer_id as string) ?? '', r.id]))
  }

  const c = await findClient(sb, str(args.cliente))
  if (typeof c === 'string') return c
  const desde = isDate(args.desde) ? str(args.desde) : null

  if (name === 'historial_cliente') return (await buildHistorial(sb, c.id, { desde })).text

  if (name === 'formularios_cliente') {
    let q = sb.from('form_submissions').select('form_type, form_title, answers, reviewed, created_at').eq('client_id', c.id).order('created_at', { ascending: false }).limit(200)
    if (desde) q = q.gte('created_at', desde)
    if (str(args.tipo)) q = q.eq('form_type', str(args.tipo))
    const { data, error } = await q
    if (error) throw new Error(error.message)
    const subs = (data ?? []) as { form_type: string; form_title: string; answers: { q: string; a: string }[]; reviewed: boolean; created_at: string }[]
    if (!subs.length) return `${c.name} no tiene formularios${desde ? ` desde el ${desde}` : ''}.`
    return `# Formularios de ${c.name}${desde ? ` desde el ${desde}` : ''} (${subs.length}, del más reciente al más antiguo)\n\n` + subs.map((s) =>
      `## ${s.created_at.slice(0, 10)} · ${s.form_title} (${s.form_type})${s.reviewed ? ' · revisado' : ' · sin revisar'}\n` + (Array.isArray(s.answers) ? s.answers : []).map((x) => `- **${cell(x.q)}** ${cell(x.a) || '_(sin respuesta)_'}`).join('\n')).join('\n\n')
  }

  if (name === 'cumplimiento_cliente') {
    const today = madridToday()
    const hasta = isDate(args.hasta) && str(args.hasta) < today ? str(args.hasta) : today
    const from = desde ?? addDays(mondayOf(hasta), -7 * 7)
    const { data, error } = await sb.from('events').select('event_date, type, title, completed').eq('client_id', c.id).gte('event_date', from).lte('event_date', hasta).order('event_date')
    if (error) throw new Error(error.message)
    const evs = (data ?? []) as { event_date: string; type: string; title: string | null; completed: boolean }[]
    if (!evs.length) return `${c.name} no tiene tareas de agenda entre el ${from} y el ${hasta}.`
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '—')
    const wk = new Map<string, { d: number; t: number; e: [number, number] }>()
    const ty = new Map<string, [number, number]>()
    for (const e of evs) {
      const k = mondayOf(e.event_date)
      const w = wk.get(k) ?? { d: 0, t: 0, e: [0, 0] }
      w.t++; if (e.completed) w.d++
      if (e.type === 'entreno') { w.e[1]++; if (e.completed) w.e[0]++ }
      wk.set(k, w)
      const t = ty.get(e.type) ?? [0, 0]; t[1]++; if (e.completed) t[0]++; ty.set(e.type, t)
    }
    const done = evs.filter((e) => e.completed).length
    const missed = evs.filter((e) => !e.completed && e.event_date < today)
    return [
      `# Cumplimiento de la agenda de ${c.name}`,
      `Del ${from} al ${hasta}. Total: **${pct(done, evs.length)}** (${done} de ${evs.length} tareas). Las tareas de hoy cuentan aunque aún estén pendientes.`,
      '## Por semana', mdTable(['Semana (lunes)', 'Cumplimiento', 'Hechas', 'Entrenos'], Array.from(wk.entries()).map(([k, w]) => [k, pct(w.d, w.t), `${w.d}/${w.t}`, w.e[1] ? `${w.e[0]}/${w.e[1]}` : '—'])),
      '## Por tipo de tarea', mdTable(['Tipo', 'Cumplimiento', 'Hechas'], Array.from(ty.entries()).sort((a, b) => b[1][1] - a[1][1]).map(([k, t]) => [TYPE_LABEL[k] ?? k, pct(t[0], t[1]), `${t[0]}/${t[1]}`])),
      `## Tareas no hechas (${missed.length})`, mdTable(['Fecha', 'Tarea'], missed.slice(-60).map((e) => [e.event_date, e.title || TYPE_LABEL[e.type] || e.type])),
    ].join('\n\n')
  }
  throw new Error(`Herramienta desconocida: ${name}`)
}

// ---------- servidor MCP (JSON-RPC por POST, sin SSE) ----------
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
async function rpc(sb: SupabaseClient, m: Rpc): Promise<unknown | null> {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } })
  if (m.id === undefined || m.id === null) return null // notificación: sin respuesta
  switch (m.method) {
    case 'initialize': {
      const asked = str(m.params?.protocolVersion)
      return ok({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'ethos-gym', title: 'ETHOS GYM', version: '1.0.0' },
        instructions: 'Datos de los clientes de ETHOS GYM, solo lectura. Busca primero al cliente con listar_clientes si no estás seguro del nombre. historial_cliente devuelve entrenos y métricas; formularios_cliente, sus reportes; cumplimiento_cliente, su agenda.',
      })
    }
    case 'ping': return ok({})
    case 'tools/list': return ok({ tools: TOOLS })
    case 'tools/call': {
      const name = str(m.params?.name)
      if (!TOOLS.some((t) => t.name === name)) return fail(-32602, `Herramienta desconocida: ${name}`)
      try {
        const text = await runTool(sb, name, (m.params?.arguments ?? {}) as Record<string, unknown>)
        return ok({ content: [{ type: 'text', text }], isError: false })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: `No se pudo completar la consulta: ${e instanceof Error ? e.message : String(e)}` }], isError: true })
      }
    }
    case 'resources/list': return ok({ resources: [] })
    case 'prompts/list': return ok({ prompts: [] })
    default: return fail(-32601, `Método no admitido: ${m.method}`)
  }
}

async function mcp(req: Req, res: Res, sb: SupabaseClient) {
  const o = origin(req)
  const unauthorized = (desc: string) => {
    res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}", error="invalid_token", error_description="${desc}"`)
    return res.status(401).json({ error: 'invalid_token', error_description: desc })
  }
  const auth = h(req, 'authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return unauthorized('Falta el token de acceso.')
  const t = verify<{ sub: string; iat: number; rs: string }>(auth.slice(7), 'acc')
  if (!t) return unauthorized('Token no válido o caducado.')
  if (t.rs && t.rs.replace(/\/$/, '') !== `${o}/api/mcp`) return unauthorized('El token es para otro servidor.')
  if (!(await trainerOk(sb, t.sub, t.iat))) return unauthorized('Acceso retirado.')

  if (req.method === 'GET') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Este servidor solo admite POST (sin SSE).' }) }
  if (req.method === 'DELETE') return res.status(200).json({ ok: true })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no admitido.' })
  const pv = h(req, 'mcp-protocol-version')
  if (pv && !PROTOCOLS.includes(pv)) return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: `Versión de protocolo no admitida: ${pv}` } })

  const raw = body(req) as Rpc | Rpc[]
  const batch = Array.isArray(raw) ? raw : [raw]
  if (!batch.length || batch.some((m) => !m || typeof m !== 'object')) return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Petición no válida.' } })
  const out = (await Promise.all(batch.map((m) => rpc(sb, m)))).filter((x) => x !== null)
  if (!out.length) { res.status(202); return res.end() }
  res.setHeader('Content-Type', 'application/json')
  return res.status(200).json(Array.isArray(raw) ? out : out[0])
}

// ---------- entrada ----------
export default async function handler(req: Req, res: Res) {
  cors(res)
  if (req.method === 'OPTIONS') { res.status(204); return res.end() }
  const q = query(req)
  const path = new URL(req.url ?? '/', 'http://x').pathname
  const op = q.op || (path.startsWith('/oauth/') ? path.slice(7) : path.includes('oauth-protected-resource') ? 'prm' : path.includes('oauth-authorization-server') ? 'asm' : 'mcp')
  const o = origin(req)
  try {
    if (op === 'prm') return res.status(200).json(prm(o))
    if (op === 'asm') return res.status(200).json(asm(o))
    if (op === 'register') return req.method === 'POST' ? register(req, res) : res.status(405).json({ error: 'Usa POST.' })
    const sb = createClient(process.env.SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string, { auth: { persistSession: false, autoRefreshToken: false } })
    if (op === 'authorize') return await authorize(req, res, sb)
    if (op === 'token') return req.method === 'POST' ? await token(req, res, sb) : res.status(405).json({ error: 'Usa POST.' })
    return await mcp(req, res, sb)
  } catch (e) {
    return res.status(500).json({ error: 'server_error', error_description: e instanceof Error ? e.message : String(e) })
  }
}
