import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma } from './lib/prisma';
import { slugify } from './lib/util';

/**
 * Seeds the example tenant hierarchy so the super-admin console has real data to
 * show:
 *
 *   Pinnacle (platform operator)            -> one super-admin, sees every tenant
 *     +-- Pantaloons   (tenant org)         -> OWNER + ADMIN + EDITOR + VIEWER
 *     +-- Pizza Hut    (tenant org)         -> OWNER + ADMIN + EDITOR + VIEWER
 *     +-- Flipkart     (tenant org)         -> OWNER + ADMIN + EDITOR + VIEWER
 *
 * Every account shares the same demo password (DEMO_PASSWORD, default below) so
 * you can log in as any role and watch the role-based access behave.
 *
 * Fully idempotent: orgs are upserted by slug and users by email, so running it
 * again just refreshes the accounts instead of creating duplicates. It does NOT
 * touch any organization or user that isn't part of this demo set.
 */

const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';

type Member = { name: string; email: string; role: Role };

type Tenant = { name: string; domain: string; members: Member[] };

// Each tenant gets the full ladder of org roles.
const tenants: Tenant[] = [
  {
    name: 'Pantaloons',
    domain: 'pantaloons.com',
    members: [
      { name: 'Priya Owner', email: 'owner@pantaloons.com', role: 'OWNER' },
      { name: 'Arjun Admin', email: 'admin@pantaloons.com', role: 'ADMIN' },
      { name: 'Ellen Editor', email: 'editor@pantaloons.com', role: 'EDITOR' },
      { name: 'Vikram Viewer', email: 'viewer@pantaloons.com', role: 'VIEWER' },
    ],
  },
  {
    name: 'Pizza Hut',
    domain: 'pizzahut.com',
    members: [
      { name: 'Olivia Owner', email: 'owner@pizzahut.com', role: 'OWNER' },
      { name: 'Aditi Admin', email: 'admin@pizzahut.com', role: 'ADMIN' },
      { name: 'Ethan Editor', email: 'editor@pizzahut.com', role: 'EDITOR' },
      { name: 'Veena Viewer', email: 'viewer@pizzahut.com', role: 'VIEWER' },
    ],
  },
  {
    name: 'Flipkart',
    domain: 'flipkart.com',
    members: [
      { name: 'Omar Owner', email: 'owner@flipkart.com', role: 'OWNER' },
      { name: 'Ananya Admin', email: 'admin@flipkart.com', role: 'ADMIN' },
      { name: 'Esha Editor', email: 'editor@flipkart.com', role: 'EDITOR' },
      { name: 'Varun Viewer', email: 'viewer@flipkart.com', role: 'VIEWER' },
    ],
  },
];

const roleColor: Record<Role, string> = {
  OWNER: '#7c3aed',
  ADMIN: '#e11d48',
  EDITOR: '#2563eb',
  VIEWER: '#64748b',
};

/** Create the org if its slug is new, otherwise return the existing one (keeps its id/data). */
async function upsertOrg(name: string) {
  const slug = slugify(name);
  return prisma.organization.upsert({
    where: { slug },
    update: { name },
    create: { name, slug },
  });
}

/** Create or refresh a user by email, pinning its org / role / super-admin flag + demo password. */
async function upsertUser(opts: { name: string; email: string; role: Role; organizationId: string; isSuperAdmin?: boolean }) {
  const email = opts.email.toLowerCase();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const color = opts.isSuperAdmin ? '#0f172a' : roleColor[opts.role];
  return prisma.user.upsert({
    where: { email },
    update: { name: opts.name, role: opts.role, organizationId: opts.organizationId, isSuperAdmin: opts.isSuperAdmin ?? false, active: true, color, passwordHash },
    create: { name: opts.name, email, role: opts.role, organizationId: opts.organizationId, isSuperAdmin: opts.isSuperAdmin ?? false, color, passwordHash },
  });
}

export async function seedDemo() {
  // 1. Pinnacle: the platform operator org + its single super-admin.
  const pinnacle = await upsertOrg('Pinnacle');
  await upsertUser({ name: 'Pinnacle Super Admin', email: 'superadmin@pinnacle.in', role: 'OWNER', organizationId: pinnacle.id, isSuperAdmin: true });

  // 2. Tenant orgs, each with the full OWNER/ADMIN/EDITOR/VIEWER ladder.
  for (const tenant of tenants) {
    const org = await upsertOrg(tenant.name);
    for (const m of tenant.members) {
      await upsertUser({ name: m.name, email: m.email, role: m.role, organizationId: org.id });
    }
  }

  const lines = [
    '',
    'Demo hierarchy ready (password for every account below: ' + DEMO_PASSWORD + ')',
    '',
    '  Pinnacle (super-admin)   superadmin@pinnacle.in',
    ...tenants.flatMap((t) => [
      '  ' + t.name,
      ...t.members.map((m) => '    ' + m.role.padEnd(6) + ' ' + m.email),
    ]),
    '',
  ];
  console.log(lines.join('\n'));
}

if (require.main === module) {
  seedDemo().then(() => prisma.$disconnect()).catch((e) => { console.error(e); process.exit(1); });
}
