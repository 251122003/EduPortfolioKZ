// Demo data for local development: `npx prisma db seed`.
// Everything here is SYNTHETIC: the IINs have valid check digits but belong to nobody,
// the phones are fictional and the organization does not exist.
// Safe to run again: existing rows are found by their unique keys and left as they are.

import { PrismaPg } from '@prisma/adapter-pg';
import argon2 from 'argon2';
import { IdentityCrypto, normalizePhone } from '../src/common/identity/identity-crypto.js';
import { iinCheckDigit } from '../src/common/identity/iin.js';
import { type FactTheme, PrismaClient } from '../src/generated/prisma/client.js';

try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on variables already set in the environment.
}

const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Password-2026';

interface DemoStudent {
  first11: string; // YYMMDD + century/sex digit + serial; the check digit is computed
  fullName: string;
  phone: string;
}

const STUDENTS: DemoStudent[] = [
  { first11: '08031560001', fullName: 'Сейтқали Аружан', phone: '+7 701 000 00 01' },
  { first11: '09070250002', fullName: 'Ахметов Данияр', phone: '+7 701 000 00 02' },
  { first11: '06112060003', fullName: 'Нұрланова Әлия', phone: '+7 701 000 00 03' },
];

// BE-34: facts of the week. Found again by text_ru, so a second run adds nothing.
const FACTS: {
  theme: FactTheme;
  textRu: string;
  textKk: string;
  sourceName: string;
  sourceUrl: string;
}[] = [
  {
    theme: 'university',
    textRu:
      'Старейшее действующее учебное заведение мира — университет аль-Карауин в Фесе (Марокко), основанный в 859 году Фатимой аль-Фихри.',
    textKk:
      'Әлемдегі ең көне жұмыс істеп тұрған оқу орны — 859 жылы Фатима әл-Фихри негізін қалаған Фестегі (Марокко) әл-Қаруин университеті.',
    sourceName: 'Guinness World Records (через HowStuffWorks)',
    sourceUrl: 'https://people.howstuffworks.com/oldest-university-in-the-world.htm',
  },
  {
    theme: 'kazakhstan',
    textRu:
      '8 января 1864 года Ыбырай Алтынсарин открыл в Тургае школу для казахских детей — в ней учились 16 мальчиков.',
    textKk:
      '1864 жылғы 8 қаңтарда Ыбырай Алтынсарин Торғайда қазақ балаларына арналған мектеп ашты — онда 16 ұл оқыды.',
    sourceName: 'The Astana Times',
    sourceUrl:
      'https://astanatimes.com/2026/11/educator-who-changed-kazakh-schooling-remembering-ybyrai-altynsarin/',
  },
  {
    theme: 'science',
    textRu:
      'Первая Международная математическая олимпиада прошла в 1959 году в Румынии — участвовали 7 стран. Сейчас — больше 110.',
    textKk:
      'Тұңғыш Халықаралық математикалық олимпиада 1959 жылы Румынияда өтті — 7 ел қатысты. Қазір 110-нан астам ел қатысады.',
    sourceName: 'IMO official',
    sourceUrl: 'https://www.imo-official.org/about/',
  },
  {
    theme: 'kazakhstan',
    textRu:
      'В 2010 году Международная математическая олимпиада проходила в Казахстане — в Алматы и Астане.',
    textKk: '2010 жылы Халықаралық математикалық олимпиада Қазақстанда — Алматы мен Астанада өтті.',
    sourceName: 'Wikipedia: List of IMOs',
    sourceUrl: 'https://en.wikipedia.org/wiki/List_of_International_Mathematical_Olympiads',
  },
  {
    theme: 'world',
    textRu:
      '24 января — Международный день образования. ООН объявила его 3 декабря 2018 года, впервые отметили в 2019-м.',
    textKk:
      '24 қаңтар — Халықаралық білім беру күні. БҰҰ оны 2018 жылғы 3 желтоқсанда жариялады, алғаш рет 2019 жылы атап өтілді.',
    sourceName: 'United Nations',
    sourceUrl: 'https://www.un.org/en/observances/education-day',
  },
  {
    theme: 'history',
    textRu:
      'Луи Брайль придумал шрифт для незрячих из шести точек в 1824 году, когда ему было 15 лет.',
    textKk:
      'Луи Брайль зағип жандарға арналған алты нүктелі жазуды 1824 жылы, 15 жасында ойлап тапты.',
    sourceName: 'Britannica Kids',
    sourceUrl: 'https://kids.britannica.com/students/article/Braille/273326',
  },
  {
    theme: 'school',
    textRu:
      'Первый детский сад открыл Фридрих Фрёбель в 1837 году в Бад-Бланкенбурге (Германия), а слово «киндергартен» придумал в 1840 году.',
    textKk:
      'Алғашқы балабақшаны Фридрих Фрёбель 1837 жылы Бад-Бланкенбургте (Германия) ашты, ал «киндергартен» сөзін 1840 жылы ойлап тапты.',
    sourceName: 'Wikipedia: Friedrich Fröbel',
    sourceUrl: 'https://en.wikipedia.org/wiki/Friedrich_Fr%C3%B6bel',
  },
];

function syntheticIin(first11: string): string {
  const check = iinCheckDigit(first11);
  if (check === null) {
    throw new Error(`Pick another serial: ${first11} has no valid check digit`);
  }
  return `${first11}${check}`;
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Add it to backend/.env');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const crypto = IdentityCrypto.fromEnv();
  const passwordHash = await argon2.hash(DEMO_PASSWORD);

  try {
    // 1. Admin
    const admin = await prisma.user.upsert({
      where: { login: 'admin@eduportfolio.test' },
      update: {},
      create: { role: 'admin', login: 'admin@eduportfolio.test', passwordHash },
    });

    // 2. Verified organization and its staff account
    const organization = await prisma.organization.upsert({
      where: { bin: '260140000001' },
      update: {},
      create: {
        name: 'Demo Olympiad Center',
        bin: '260140000001',
        type: 'education_center',
        status: 'verified',
        contact: 'contact@olympiad.test',
      },
    });
    const orgUser = await prisma.user.upsert({
      where: { login: 'org@eduportfolio.test' },
      update: {},
      create: {
        role: 'organization',
        login: 'org@eduportfolio.test',
        passwordHash,
        organizationId: organization.id,
      },
    });

    // 2b. Organization waiting for admin verification (BE-09 demo). No staff account.
    // An existing row is left as it is: once the admin has verified it, the seed does not
    // put it back to pending (a status change without an audit entry would break the rules).
    const pendingOrganization = await prisma.organization.upsert({
      where: { bin: '260140000002' },
      update: {},
      create: {
        name: 'Demo Pending School',
        bin: '260140000002',
        type: 'school',
        status: 'pending',
        contact: 'contact@pending-school.test',
      },
    });

    // 3. Unclaimed student records, the way an organization creates them in UC-2
    const students = [];
    for (const demo of STUDENTS) {
      const iin = syntheticIin(demo.first11);
      const phone = normalizePhone(demo.phone);
      if (phone === null) {
        throw new Error(`Bad demo phone ${demo.phone}`);
      }
      const student = await prisma.student.upsert({
        where: { iinHash: crypto.hash('iin', iin) },
        update: {},
        create: {
          iinHash: crypto.hash('iin', iin),
          iinEncrypted: crypto.encrypt(iin),
          phoneHash: crypto.hash('phone', phone),
          phoneEncrypted: crypto.encrypt(phone),
          fullName: demo.fullName,
        },
      });
      students.push(student);
    }

    // 4. One event
    const eventTitle = 'Regional Mathematics Olympiad 2026';
    const event =
      (await prisma.event.findFirst({
        where: { organizationId: organization.id, title: eventTitle },
      })) ??
      (await prisma.event.create({
        data: {
          organizationId: organization.id,
          title: eventTitle,
          eventDate: new Date('2026-10-15'),
          level: 'regional',
          subject: 'mathematics',
        },
      }));

    // 5. Awards: each new one gets an audit entry and an AI review job, as in UC-2 step 5
    const awards = [
      {
        student: students[0],
        place: 1,
        type: 'diploma',
        documentNumber: 'DEMO-2026-001',
        status: 'active',
      },
      {
        student: students[1],
        place: 2,
        type: 'diploma',
        documentNumber: 'DEMO-2026-002',
        status: 'active',
      },
      {
        student: students[2],
        place: null,
        type: 'certificate',
        documentNumber: 'DEMO-2026-003',
        status: 'active',
      },
      {
        student: students[0],
        place: 3,
        type: 'diploma',
        documentNumber: 'DEMO-2026-004',
        status: 'revoked',
      },
    ] as const;

    let created = 0;
    for (const item of awards) {
      const existing = await prisma.award.findUnique({
        where: {
          organizationId_documentNumber: {
            organizationId: organization.id,
            documentNumber: item.documentNumber,
          },
        },
      });
      if (existing) {
        continue;
      }
      await prisma.$transaction(async (tx) => {
        const award = await tx.award.create({
          data: {
            organizationId: organization.id,
            eventId: event.id,
            studentId: item.student.id,
            place: item.place,
            type: item.type,
            documentNumber: item.documentNumber,
            status: item.status,
            createdBy: orgUser.id,
          },
        });
        // Audit entries never contain IIN, phone or full name.
        await tx.auditLog.create({
          data: {
            actorId: orgUser.id,
            entity: 'award',
            entityId: award.id,
            action: 'create',
            after: {
              documentNumber: award.documentNumber,
              status: award.status,
              place: award.place,
            },
          },
        });
        await tx.aiJob.create({ data: { awardId: award.id } });
      });
      created += 1;
    }

    // 6. Facts of the week (BE-34). One by one, so created_at keeps the list order.
    let factsCreated = 0;
    for (const fact of FACTS) {
      const existingFact = await prisma.fact.findFirst({ where: { textRu: fact.textRu } });
      if (existingFact) {
        continue;
      }
      await prisma.$transaction(async (tx) => {
        const row = await tx.fact.create({ data: fact });
        await tx.auditLog.create({
          data: {
            actorId: admin.id,
            entity: 'fact',
            entityId: row.id,
            action: 'create',
            after: { ...fact, active: row.active },
          },
        });
      });
      factsCreated += 1;
    }

    console.log('Seed finished.');
    console.log(`  admin:        ${admin.login}`);
    console.log(`  organization: ${orgUser.login} (${organization.name})`);
    console.log(`  pending org:  ${pendingOrganization.name} (${pendingOrganization.status})`);
    console.log(`  students:    ${students.length}, awards created now: ${created}`);
    console.log(`  facts created now: ${factsCreated}`);
    console.log(`  password for both accounts: ${DEMO_PASSWORD} (local demo data only)`);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
