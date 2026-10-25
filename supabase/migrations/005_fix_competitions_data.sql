-- =============================================================================
-- Compe-In — Forward Migration 005: Fix Competition Data & Stages
-- Updates STACK 2026, FinTechathon 2026, and Qiskit Fall Fest ITS 2026
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. FinTechathon 2026 - International Track (AI & Blockchain)
-- Timezone: Shenzhen China Standard Time (CST / UTC+8 = WIB+1)
-- 23:59 CST = 22:59 WIB = 15:59:00Z
-- Merge registration and preliminary submission into a single non-overlapping stage.
-- ---------------------------------------------------------------------------

do $$
declare
  v_fin_id uuid;
begin
  select id into v_fin_id from public.competitions where slug = 'fintechathon-2026-international';
  if v_fin_id is not null then
    -- Delete existing stages to replace with accurate schedule
    delete from public.stages where competition_id = v_fin_id;

    insert into public.stages (
      competition_id, name, type, start_date, end_date,
      is_free, price_idr, price_note, is_attendance_required, sort_order
    ) values
      (
        v_fin_id,
        'Pendaftaran & Pengumpulan Karya Preliminary (AI & Blockchain)',
        'registration',
        '2026-08-09T16:00:00Z', -- 2026-08-10 00:00 CST / 23:00 WIB
        '2026-10-09T15:59:00Z', -- 2026-10-09 23:59 CST / 22:59 WIB
        true, 0, 'Gratis via portal resmi WeBank & Shenzhen University', false, 0
      ),
      (
        v_fin_id,
        'Pengumuman Finalis (Shortlisted for Finals)',
        'announcement',
        '2026-10-12T02:00:00Z', -- 2026-10-12 10:00 CST / 09:00 WIB
        '2026-10-12T10:00:00Z', -- 2026-10-12 18:00 CST / 17:00 WIB
        true, 0, null, false, 1
      ),
      (
        v_fin_id,
        'Pengumpulan Berkas Final (Submission of Works for the Finals)',
        'submission',
        '2026-10-12T10:00:00Z', -- 2026-10-12 18:00 CST / 17:00 WIB
        '2026-10-23T15:59:00Z', -- 2026-10-23 23:59 CST / 22:59 WIB
        true, 0, 'Dokumen arsitektur sistem, source code, dan video demo final', false, 2
      ),
      (
        v_fin_id,
        'Presentasi & Roadshow Babak Final (Final Works Presentation)',
        'event',
        '2026-10-24T01:00:00Z', -- 2026-10-24 09:00 CST / 08:00 WIB
        '2026-10-24T09:00:00Z', -- 2026-10-24 17:00 CST / 16:00 WIB
        true, 0, 'Roadshow pitching daring interaktif dengan dewan juri internasional WeBank', true, 3
      ),
      (
        v_fin_id,
        'Pengumuman Pemenang & Award Ceremony',
        'announcement',
        '2026-10-29T07:00:00Z', -- 2026-10-29 15:00 CST / 14:00 WIB
        '2026-10-29T09:00:00Z', -- 2026-10-29 17:00 CST / 16:00 WIB
        true, 0, null, false, 4
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. STACK 2026 (GDGoC ITB)
-- Timezone: Asia/Jakarta (WIB / UTC+7). 23:59 WIB = 16:59:00Z.
-- Preliminary submission spans whole registration period until Nov 10.
-- Semifinal submission runs Nov 18 - Nov 30.
-- Product Improvement ends Dec 16 08:00 WIB when Final Day starts.
-- ---------------------------------------------------------------------------

do $$
declare
  v_stack_id uuid;
begin
  select id into v_stack_id from public.competitions where slug = 'stack-2026';
  if v_stack_id is not null then
    delete from public.stages where competition_id = v_stack_id;

    insert into public.stages (
      competition_id, name, type, start_date, end_date,
      is_free, price_idr, price_note, is_attendance_required, sort_order
    ) values
      (
        v_stack_id,
        'Pendaftaran Tim (Free Registration)',
        'registration',
        '2026-10-19T17:00:00Z', -- 2026-10-20 00:00 WIB
        '2026-11-05T16:59:00Z', -- 2026-11-05 23:59 WIB
        true, 0, 'Pendaftaran tim gratis', false, 0
      ),
      (
        v_stack_id,
        'Pengumpulan Abstrak Preliminary',
        'submission',
        '2026-10-19T17:00:00Z', -- 2026-10-20 00:00 WIB
        '2026-11-10T16:59:00Z', -- 2026-11-10 23:59 WIB
        true, 0, 'Submisi berkas abstrak PDF (300-500 kata) & twibbon Instagram', false, 1
      ),
      (
        v_stack_id,
        'Pengumuman Semifinalis',
        'announcement',
        '2026-11-18T10:00:00Z', -- 2026-11-18 17:00 WIB
        '2026-11-18T16:59:00Z', -- 2026-11-18 23:59 WIB
        true, 0, null, false, 2
      ),
      (
        v_stack_id,
        'Pengembangan & Pengumpulan Proposal Semifinal',
        'submission',
        '2026-11-18T10:00:00Z', -- 2026-11-18 17:00 WIB
        '2026-11-30T16:59:00Z', -- 2026-11-30 23:59 WIB
        false, 120000, 'Commitment fee bagi tim yang lolos ke tahap Semifinal', false, 3
      ),
      (
        v_stack_id,
        'Pengumuman Top 10 Finalis',
        'announcement',
        '2026-12-07T10:00:00Z', -- 2026-12-07 17:00 WIB
        '2026-12-07T16:59:00Z', -- 2026-12-07 23:59 WIB
        true, 0, null, false, 4
      ),
      (
        v_stack_id,
        'Pengembangan Prototipe (Product Improvement)',
        'event',
        '2026-12-07T10:00:00Z', -- 2026-12-07 17:00 WIB
        '2026-12-16T01:00:00Z', -- 2026-12-16 08:00 WIB
        true, 0, 'Penyempurnaan prototipe aplikasi sebelum Final Day', false, 5
      ),
      (
        v_stack_id,
        'Final Day (Build Session & Pitching)',
        'event',
        '2026-12-16T01:00:00Z', -- 2026-12-16 08:00 WIB
        '2026-12-16T11:00:00Z', -- 2026-12-16 18:00 WIB
        true, 0, 'Luring di ITB Bandung', true, 6
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Qiskit Fall Fest ITS 2026 — Quantum Hackathon
-- Clarify Training Series schedule: 8 discrete sessions (not 42-day nonstop daily class)
-- Update competition description with full session breakdown.
-- ---------------------------------------------------------------------------

do $$
declare
  v_qiskit_id uuid;
begin
  select id into v_qiskit_id from public.competitions where slug = 'qiskit-fall-fest-its-2026';
  if v_qiskit_id is not null then
    -- Update description
    update public.competitions
    set description = 'Kompetisi riset, algoritma quantum computing, dan hackathon inovasi kuantum persembahan Institut Teknologi Sepuluh Nopember bekerja sama dengan IBM Quantum.

Agenda Pelatihan Berkala (Training Series - 8 Sesi Terjadwal):
- Sesi 1 (7 Okt 2026, 16:00 WIB, Online): QFF Opening & Intro to Quantum Information (Riza Alaudin Syah, M.Sc. & Dr. Muhammad Taufiqi, M.Si)
- Sesi 2 (12 Okt 2026, 16:00 WIB, Online): Foundation of Quantum Circuit (Prinsip sirkuit kuantum & quantum logic gates)
- Sesi 3 (14 Okt 2026, 10:00 WIB, Hybrid): Opening Ceremony & Launching ITS Quantum Hub
- Sesi 4 (26 Okt 2026, 16:00 WIB, Online): Quantum Algorithm (Algoritma Deutsch-Jozsa, Grover, Shor & speedup mechanisms)
- Sesi 5 (28 Okt 2026, 20:00 WIB, Online): Introduction to Qiskit (Hands-on masterclass SDK Qiskit 1.x oleh IBM Quantum specialist)
- Sesi 6 (4 Nov 2026, 16:00 WIB, Online): Quantum Mechanics (Fondasi mekanika kuantum untuk teknologi kuantum modern)
- Sesi 7 (11 Nov 2026, 16:00 WIB, Online): Quantum Teleportation (Prinsip & sirkuit teleportasi, superdense coding & entanglement)
- Sesi 8 (18 Nov 2026, 16:00 WIB, Online): Quantum AI (Quantum Machine Learning, QNN, & frontiers of Quantum AI)

Setelah rangkaian pelatihan, peserta hackathon akan mengikuti Quantum Hackathon Sprint untuk memecahkan tantangan optimasi, simulasi material, atau kriptografi kuantum.'
    where id = v_qiskit_id;

    -- Update workshop stage price_note
    update public.stages
    set price_note = 'Rangkaian 8 sesi berkala (bukan pelatihan harian nonstop): 7, 12, 14, 26, 28 Okt & 4, 11, 18 Nov 2026 pukul 16:00 / 20:00 WIB.'
    where competition_id = v_qiskit_id and type = 'workshop';
  end if;
end $$;
