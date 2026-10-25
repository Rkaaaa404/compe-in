-- =============================================================================
-- Compe-In — Forward Migration 005: Fix Competition Data & Stages
-- Updates STACK 2026, FinTechathon 2026, and Qiskit Fall Fest ITS 2026
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. FinTechathon 2026 - International Track (AI as a Financial Participant)
-- Official Host: Tsinghua University PBC School of Finance (PBCSF) & WeBank
-- Official Guidebook: PBCSF Appendix 2 - Problem Description and Competition Rules
-- Timezone: Beijing Time / Shenzhen CST (UTC+8 = WIB+1). 23:59 CST = 22:59 WIB = 15:59:00Z.
-- ---------------------------------------------------------------------------

do $$
declare
  v_fin_id uuid;
begin
  select id into v_fin_id from public.competitions where slug = 'fintechathon-2026-international';
  if v_fin_id is not null then
    -- Update competition metadata to reflect official Tsinghua PBCSF & WeBank hosts and guidebook
    update public.competitions
    set
      organizer = 'Tsinghua University PBCSF & WeBank',
      guidebook_url = 'https://www.its.ac.id/international/wp-content/uploads/sites/66/2026/10/PBCSF-Appendix-2-Problem-Description-and-Competition-Rules-for-International-Track.pdf',
      description = 'The 2026 Shenzhen International FinTech Competition (FinTechathon) — International Track diselenggarakan oleh Tsinghua University PBC School of Finance (PBCSF) bekerja sama dengan WeBank.

Terbuka untuk mahasiswa internasional dari universitas di luar Tiongkok (tim 2–5 orang, minimal 60% non-Tiongkok). Mengusung tema "AI as a Financial Participant", peserta merancang dan membangun AI Agent pada 6 topik finansial:
1. Personal Finance Assistant (Smart budgeting, bill analysis, spending insights)
2. Wealth Advisory Agent (Product comparison, client risk profiling, asset allocation)
3. Cross-border & Student Finance Assistant (Remittances, tuition payments, credit building)
4. Insurance Assistant (Policy Q&A, coverage analysis, claims guidance)
5. SME Finance Copilot (Financing-option matching, cash-flow management)
6. Autonomous On-chain Wallet Agent (On-chain asset management, transaction execution, risk control)

Total prize pool RMB 250.000 (Juara 1: RMB 100.000). Finalis mendapatkan akomodasi dan tiket penerbangan pulang-pergi (fully funded) ke Shenzhen untuk berlaga di Grand Final serta fasilitas fast-track interview di WeBank.'
    where id = v_fin_id;

    -- Delete existing stages to replace with authentic official schedule
    delete from public.stages where competition_id = v_fin_id;

    insert into public.stages (
      competition_id, name, type, start_date, end_date,
      is_free, price_idr, price_note, is_attendance_required, sort_order
    ) values
      (
        v_fin_id,
        'Pendaftaran & Pengumpulan Berkas Karya (Registration & Submission)',
        'registration',
        '2026-08-30T16:00:00Z', -- 31 Agt 2026 00:00 CST / 30 Agt 23:00 WIB
        '2026-10-20T15:59:00Z', -- 20 Okt 2026 23:59 CST / 22:59 WIB
        true, 0, 'Gratis via fintechathon@ican-x.com / portal resmi Tsinghua PBCSF & WeBank', false, 0
      ),
      (
        v_fin_id,
        'Penilaian Tahap Awal oleh Dewan Juri (Online Review)',
        'evaluation',
        '2026-10-20T16:00:00Z', -- 21 Okt 2026 00:00 CST / 20 Okt 23:00 WIB
        '2026-10-30T16:00:00Z', -- 31 Okt 2026 00:00 CST / 30 Okt 23:00 WIB
        true, 0, 'Penilaian berkas teknis, demo, dan kode oleh panel pakar WeBank & akademisi universitas', false, 1
      ),
      (
        v_fin_id,
        'Pengumuman Finalis & Undangan Visa (Finalists Announced)',
        'announcement',
        '2026-10-31T02:00:00Z', -- 31 Okt 2026 10:00 CST / 09:00 WIB
        '2026-10-31T10:00:00Z', -- 31 Okt 2026 18:00 CST / 17:00 WIB
        true, 0, 'Pengumuman tim finalis sekaligus penerbitan surat undangan resmi visa & perjalanan ke Shenzhen', false, 2
      ),
      (
        v_fin_id,
        'Check-in & Kunjungan Markas WeBank di Shenzhen',
        'event',
        '2026-11-20T01:00:00Z', -- 20 Nov 2026 09:00 CST / 08:00 WIB
        '2026-11-20T09:00:00Z', -- 20 Nov 2026 17:00 CST / 16:00 WIB
        true, 0, 'Akomodasi hotel & penerbangan PP ditanggung penuh oleh penyelenggara (fully funded)', true, 3
      ),
      (
        v_fin_id,
        'Grand Final & Awards Ceremony di Shenzhen',
        'event',
        '2026-11-21T01:00:00Z', -- 21 Nov 2026 09:00 CST / 08:00 WIB
        '2026-11-23T10:00:00Z', -- 23 Nov 2026 18:00 CST / 17:00 WIB
        true, 0, 'Presentasi langsung, pitching dewan juri, demo AI agent, & penganugerahan hadiah total RMB 250.000', true, 4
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
