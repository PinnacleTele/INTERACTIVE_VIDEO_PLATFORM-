import bcrypt from 'bcryptjs';
import { prisma } from './lib/prisma';
import { config } from './lib/config';
import { slugify } from './lib/util';

/** Creates a demo organization + owner account the first time the database is empty. */
export async function seed() {
  if ((await prisma.user.count()) > 0) {
    // Non-empty DB: guarantee the platform has a super-admin, but never create a
    // second one. Only bootstrap the configured admin when NO super-admin exists
    // yet (e.g. upgrading a DB from before the isSuperAdmin flag). Once a
    // super-admin is in place, leave the super-admin set alone.
    const superAdmins = await prisma.user.count({ where: { isSuperAdmin: true } });
    if (superAdmins === 0) {
      const existing = await prisma.user.findUnique({ where: { email: config.seedAdminEmail.toLowerCase() } });
      if (existing) {
        await prisma.user.update({ where: { id: existing.id }, data: { isSuperAdmin: true } });
        console.log(`Promoted ${existing.email} to platform super-admin`);
      }
    }
    return;
  }
  const org = await prisma.organization.create({ data: { name: config.seedOrgName, slug: slugify(config.seedOrgName) } });
  await prisma.user.create({
    data: { name: 'Admin', email: config.seedAdminEmail.toLowerCase(), passwordHash: await bcrypt.hash(config.seedAdminPassword, 10), role: 'OWNER', isSuperAdmin: true, organizationId: org.id },
  });
  const tags = [
    { key: 'intro', label: 'Intro', color: '#4caf50' },
    { key: 'product', label: 'Product', color: '#2196f3' },
    { key: 'cta', label: 'Call to action', color: '#ff9800' },
    { key: 'question', label: 'Question', color: '#9c27b0' },
  ];
  await prisma.tag.createMany({ data: tags.map((t) => ({ ...t, organizationId: org.id })) });
  console.log(`Seeded organization "${org.name}" with owner ${config.seedAdminEmail}`);
}

if (require.main === module) {
  seed().then(() => prisma.$disconnect()).catch((e) => { console.error(e); process.exit(1); });
}
