// Parul University campus data — Limda, Waghodia, Vadodara 391760
// Campus pin: 22.2876424, 73.3646937
// Distances are initial ±30% map estimates until real GPS pins are dropped in Admin.

export const PARUL_CAMPUS_META = {
  address: 'Parul University, Limda, Waghodia, Vadodara 391760',
  lat: 22.2876424,
  lng: 73.3646937,
  googleMapsUrl: 'https://share.google/ezNyHWI4lojPM4U39',
};

export const PARUL_ZONES = [
  'Zone 1: Central',
  'Zone 2: Across the Road',
  'Zone 3: Middle',
  'Zone 4: South-East End',
  'Zone 5: North Side',
];

// Ordered neighbouring zones for zone-first rider dispatch
export const PARUL_ZONE_NEIGHBORS = {
  'Zone 1: Central': ['Zone 3: Middle', 'Zone 5: North Side', 'Zone 2: Across the Road', 'Zone 4: South-East End'],
  'Zone 2: Across the Road': ['Zone 1: Central', 'Zone 5: North Side', 'Zone 3: Middle', 'Zone 4: South-East End'],
  'Zone 3: Middle': ['Zone 1: Central', 'Zone 4: South-East End', 'Zone 5: North Side', 'Zone 2: Across the Road'],
  'Zone 4: South-East End': ['Zone 3: Middle', 'Zone 5: North Side', 'Zone 1: Central', 'Zone 2: Across the Road'],
  'Zone 5: North Side': ['Zone 1: Central', 'Zone 3: Middle', 'Zone 4: South-East End', 'Zone 2: Across the Road'],
};

// Map from zone name to primary pickup food courts
export const PARUL_ZONE_FOOD_COURTS = {
  'Zone 1: Central': ['F1', 'F2', 'F3'],
  'Zone 2: Across the Road': ['F5', 'F6'],
  'Zone 3: Middle': ['F7', 'F8'],
  'Zone 4: South-East End': ['F8'],
  'Zone 5: North Side': ['F4', 'F7', 'F3'],
};

// Helper for concise entries
const Z1 = 'Zone 1: Central';
const Z2 = 'Zone 2: Across the Road';
const Z3 = 'Zone 3: Middle';
const Z4 = 'Zone 4: South-East End';
const Z5 = 'Zone 5: North Side';

function loc(code, type, name, zone, opts = {}) {
  const distances = opts.d || {};
  const crossesRoad = Boolean(opts.crossesRoad || zone === Z2 || code === 'F5' || code === 'F6');
  return {
    id: `pu-${code.toLowerCase()}`,
    collegeId: 'parul-university',
    code,
    type,
    name: `${code} · ${name}`,
    shortLabel: name,
    blocks: opts.blocks || [code],
    floors: opts.floors || ['Ground', '1st', '2nd', '3rd'],
    zone,
    isActive: true,
    isFoodCourt: Boolean(opts.isFoodCourt),
    isMess: Boolean(opts.isMess),
    isGate: Boolean(opts.isGate),
    crossesRoad,
    nearestFoodCourt: opts.nearestFC || '',
    nearestDistanceM: opts.nearestM ?? null,
    secondFoodCourt: opts.secondFC || '',
    secondDistanceM: opts.secondM ?? null,
    secondCrossesRoad: Boolean(opts.secondCrossesRoad),
    foodCourtDistancesM: distances,
    isEstimated: true,
    lat: opts.lat ?? null,
    lng: opts.lng ?? null,
    entranceLat: opts.entranceLat ?? null,
    entranceLng: opts.entranceLng ?? null,
    deliveryPoint: opts.deliveryPoint || `${code} Main Entrance`,
    verificationStatus: opts.lat != null && opts.lng != null ? 'verified' : 'pending_verification',
    coordinateSource: opts.lat != null && opts.lng != null ? 'admin_verified' : 'unverified_awaiting_google_earth',
    notes: opts.notes || '',
  };
}

export const PARUL_LOCATIONS = [
  // Gates (West edge of central campus)
  loc('GATE-ENTRY', 'gate', 'Entry Gate (Main Road, beside "You are here")', Z1, {
    isGate: true,
    floors: ['Ground'],
    blocks: ['Main Road West'],
    notes: 'Main campus Entry Gate beside "You are here". A19–A21, H30, H31, F5 and F6 are across the main road.',
  }),
  loc('GATE-EXIT', 'gate', 'Exit Gate (Main Road, West Edge)', Z1, {
    isGate: true,
    floors: ['Ground'],
    blocks: ['Main Road West'],
    notes: 'Main campus Exit Gate on the west edge of the central campus.',
  }),

  // Pickup Food Courts F1–F8
  loc('F1', 'pickup_point', 'Food Court F1 (Central West)', Z1, { isFoodCourt: true, floors: ['Ground'], blocks: ['Food Court F1'] }),
  loc('F2', 'pickup_point', 'Food Court F2 (Central)', Z1, { isFoodCourt: true, floors: ['Ground'], blocks: ['Food Court F2'] }),
  loc('F3', 'pickup_point', 'Food Court F3 (Central North)', Z1, { isFoodCourt: true, floors: ['Ground'], blocks: ['Food Court F3'] }),
  loc('F4', 'pickup_point', 'Food Court F4 (North Side)', Z5, { isFoodCourt: true, floors: ['Ground'], blocks: ['Food Court F4'] }),
  loc('F5', 'pickup_point', 'Food Court F5 (Across the Road)', Z2, { isFoodCourt: true, crossesRoad: true, floors: ['Ground'], blocks: ['Food Court F5'], notes: 'Across the main road — route includes road crossing.' }),
  loc('F6', 'pickup_point', 'Food Court F6 (Across the Road)', Z2, { isFoodCourt: true, crossesRoad: true, floors: ['Ground'], blocks: ['Food Court F6'], notes: 'Across the main road — route includes road crossing.' }),
  loc('F7', 'pickup_point', 'Food Court F7 (Watcher Park / Middle)', Z3, { isFoodCourt: true, floors: ['Ground'], blocks: ['Food Court F7'] }),
  loc('F8', 'pickup_point', 'Food Court F8 (South-East)', Z4, { isFoodCourt: true, floors: ['Ground'], blocks: ['Food Court F8'] }),

  // Messes M1 & M2 (Explicitly NOT food courts)
  loc('M1', 'mess', 'Mess M1 (Student Mess — Not a food court)', Z3, { isMess: true, isFoodCourt: false, floors: ['Ground'], notes: 'Mess only — not a food court pickup point.' }),
  loc('M2', 'mess', 'Mess M2 (Student Mess — Not a food court)', Z5, { isMess: true, isFoodCourt: false, floors: ['Ground'], notes: 'Mess only — not a food court pickup point.' }),

  // Admission Cell C2
  loc('C2', 'admission_cell', 'Admission Cell (Placement, IQAC, MIS, South & North Halls)', Z1, {
    blocks: ['South Hall', 'North Hall', 'Placement Cell', 'IQAC', 'MIS Cell'],
    nearestFC: 'F1', nearestM: 190, secondFC: 'F2', secondM: 280,
    d: { F1: 190, F2: 280 },
  }),

  // Academic Buildings A1–A26
  loc('A1', 'academic_building', 'Engineering & Technology', Z1, { nearestFC: 'F1', nearestM: 200, secondFC: 'F2', secondM: 300, d: { F1: 200, F2: 300 } }),
  loc('A2', 'academic_building', 'Engineering (Diploma Studies), HR & Administration', Z1, { nearestFC: 'F1', nearestM: 130, secondFC: 'F3', secondM: 180, d: { F1: 130, F3: 180 } }),
  loc('A3', 'academic_building', 'Engineering & Technology (D Block)', Z1, { nearestFC: 'F3', nearestM: 120, secondFC: 'F2', secondM: 140, d: { F3: 120, F2: 140 } }),
  loc('A4', 'academic_building', 'Pharmacy', Z1, { nearestFC: 'F1', nearestM: 230, secondFC: 'F2', secondM: 350, d: { F1: 230, F2: 350 } }),
  loc('A5', 'academic_building', 'Engineering (Diploma Studies), Gymnasium', Z1, { nearestFC: 'F2', nearestM: 90, secondFC: 'F1', secondM: 130, d: { F2: 90, F1: 130 } }),
  loc('A6', 'academic_building', 'Nursing', Z1, { nearestFC: 'F2', nearestM: 230, secondFC: 'F1', secondM: 240, d: { F2: 230, F1: 240 } }),
  loc('A7', 'academic_building', 'Homoeopathic Medical College, Physiotherapy', Z1, { nearestFC: 'F2', nearestM: 170, secondFC: 'F3', secondM: 230, d: { F2: 170, F3: 230 } }),
  loc('A8', 'academic_building', 'Pharmacy & Research', Z1, { nearestFC: 'F2', nearestM: 280, secondFC: 'F1', secondM: 310, d: { F2: 280, F1: 310 } }),
  loc('A9', 'academic_building', 'Polytechnic', Z1, { nearestFC: 'F2', nearestM: 260, secondFC: 'F3', secondM: 310, d: { F2: 260, F3: 310 } }),
  loc('A10', 'academic_building', 'School of Pharmacy', Z1, { nearestFC: 'F2', nearestM: 330, secondFC: 'F3', secondM: 370, d: { F2: 330, F3: 370 } }),
  loc('A11', 'academic_building', 'Medical Library, Counselling Centre', Z3, { nearestFC: 'F8', nearestM: 250, secondFC: 'F7', secondM: 480, d: { F8: 250, F7: 480 } }),
  loc('A12', 'academic_building', 'Medical Sciences, Public Health, Paramedical, Symphony Hall', Z3, { nearestFC: 'F8', nearestM: 320, secondFC: 'F7', secondM: 590, d: { F8: 320, F7: 590 } }),
  loc('A13', 'academic_building', 'Ayurved', Z1, { nearestFC: 'F3', nearestM: 200, secondFC: 'F2', secondM: 250, d: { F3: 200, F2: 250 } }),
  loc('A14', 'academic_building', 'Business Administration', Z1, { nearestFC: 'F1', nearestM: 400, secondFC: 'F5', secondM: 310, secondCrossesRoad: true, d: { F1: 400, F5: 310 }, notes: 'Route to F5 includes crossing the main road.' }),
  loc('A15', 'academic_building', 'Management Studies', Z5, { nearestFC: 'F3', nearestM: 390, secondFC: 'F2', secondM: 440, d: { F3: 390, F2: 440 } }),
  loc('A16', 'academic_building', 'Architecture, Physiotherapy', Z5, { nearestFC: 'F7', nearestM: 360, secondFC: 'F3', secondM: 420, d: { F7: 360, F3: 420 } }),
  loc('A17', 'academic_building', 'Homeopathy & Research', Z5, { nearestFC: 'F4', nearestM: 130, secondFC: 'F7', secondM: 580, d: { F4: 130, F7: 580 } }),
  loc('A18', 'academic_building', 'Ayurved & Research', Z5, { nearestFC: 'F4', nearestM: 220, secondFC: 'F7', secondM: 720, d: { F4: 220, F7: 720 } }),
  loc('A19', 'academic_building', 'Technology, Hotel Management', Z2, { crossesRoad: true, nearestFC: 'F5', nearestM: 210, secondFC: 'F6', secondM: 220, d: { F5: 210, F6: 220 }, notes: 'Across the main road — route includes road crossing.' }),
  loc('A20', 'academic_building', 'Engineering Workshop', Z2, { crossesRoad: true, nearestFC: 'F5', nearestM: 70, secondFC: 'F6', secondM: 150, d: { F5: 70, F6: 150 }, notes: 'Across the main road — route includes road crossing.' }),
  loc('A21', 'academic_building', 'Applied Sciences, Pharmaceutical Education', Z2, { crossesRoad: true, nearestFC: 'F6', nearestM: 260, secondFC: 'F5', secondM: 370, d: { F6: 260, F5: 370 }, notes: 'Across the main road — route includes road crossing.' }),
  loc('A22', 'academic_building', 'Design, Fine Arts, Performing Arts', Z4, { nearestFC: 'F8', nearestM: 240, secondFC: 'F4', secondM: 520, d: { F8: 240, F4: 520 } }),
  loc('A23', 'academic_building', 'Subhash Chandra Bose Bhawan (Law, Commerce, Arts, Agriculture & others)', Z5, { nearestFC: 'F4', nearestM: 260, secondFC: 'F7', secondM: 430, d: { F4: 260, F7: 430 } }),
  loc('A24', 'academic_building', 'Bhagat Singh Bhawan (Computer Application, Engineering)', Z5, { nearestFC: 'F7', nearestM: 190, secondFC: 'F3', secondM: 420, d: { F7: 190, F3: 420 } }),
  loc('A25', 'academic_building', 'C.V. Raman Centre', Z5, { nearestFC: 'F7', nearestM: 260, secondFC: 'F4', secondM: 420, d: { F7: 260, F4: 420 } }),
  loc('A26', 'academic_building', '24 Frames Studio', Z4, { nearestFC: 'F8', nearestM: 310, secondFC: 'F4', secondM: 520, d: { F8: 310, F4: 520 } }),

  // Hostels H1–H34
  loc('H1', 'hostel', 'Shastri Bhawan A', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F3', nearestM: 160, secondFC: 'F7', secondM: 160, d: { F3: 160, F7: 160 } }),
  loc('H2', 'hostel', 'Shastri Bhawan B', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F2', nearestM: 170, secondFC: 'F3', secondM: 180, d: { F2: 170, F3: 180 } }),
  loc('H3', 'hostel', 'Shastri Bhawan C', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F2', nearestM: 190, secondFC: 'F3', secondM: 210, d: { F2: 190, F3: 210 } }),
  loc('H4', 'hostel', 'Marie Curie Residence', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F2', nearestM: 290, secondFC: 'F3', secondM: 320, d: { F2: 290, F3: 320 } }),
  loc('H5', 'hostel', 'Sarojini Bhawan A', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F2', nearestM: 380, secondFC: 'F1', secondM: 420, d: { F2: 380, F1: 420 } }),
  loc('H6', 'hostel', 'Sarojini Bhawan B', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F2', nearestM: 390, secondFC: 'F3', secondM: 430, d: { F2: 390, F3: 430 } }),
  loc('H7', 'hostel', 'Sarojini Bhawan C', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 460, secondFC: 'F2', secondM: 560, d: { F8: 460, F2: 560 } }),
  loc('H8', 'hostel', 'Indira Bhawan A', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 420, secondFC: 'F2', secondM: 510, d: { F8: 420, F2: 510 } }),
  loc('H9', 'hostel', 'Indira Bhawan B', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 390, secondFC: 'F2', secondM: 480, d: { F8: 390, F2: 480 } }),
  loc('H10', 'hostel', 'Indira Bhawan C', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 400, secondFC: 'F2', secondM: 420, d: { F8: 400, F2: 420 } }),
  loc('H11', 'hostel', 'Albert Einstein Residence', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 340, secondFC: 'F7', secondM: 380, d: { F8: 340, F7: 380 } }),
  loc('H12', 'hostel', 'Kalam Bhawan A', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F7', nearestM: 310, secondFC: 'F8', secondM: 330, d: { F7: 310, F8: 330 } }),
  loc('H13', 'hostel', 'Kalam Bhawan B', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F7', nearestM: 260, secondFC: 'F2', secondM: 320, d: { F7: 260, F2: 320 } }),
  loc('H14', 'hostel', 'Kalam Bhawan C', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F7', nearestM: 220, secondFC: 'F8', secondM: 330, d: { F7: 220, F8: 330 } }),
  loc('H15', 'hostel', 'Tagore Bhawan A', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F7', nearestM: 200, secondFC: 'F8', secondM: 290, d: { F7: 200, F8: 290 } }),
  loc('H16', 'hostel', 'Tagore Bhawan B', Z3, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F7', nearestM: 220, secondFC: 'F8', secondM: 320, d: { F7: 220, F8: 320 } }),
  loc('H17', 'hostel', 'Dhyan Bhawan', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 110, secondFC: 'F7', secondM: 380, d: { F8: 110, F7: 380 } }),
  loc('H18', 'hostel', 'Janki Bhawan', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 100, secondFC: 'F7', secondM: 420, d: { F8: 100, F7: 420 } }),
  loc('H19', 'hostel', 'Teresa Bhawan A', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th', '5th'], nearestFC: 'F8', nearestM: 500, secondFC: 'F2', secondM: 690, d: { F8: 500, F2: 690 } }),
  loc('H20', 'hostel', 'Teresa Bhawan B', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th', '5th'], nearestFC: 'F8', nearestM: 470, secondFC: 'F7', secondM: 750, d: { F8: 470, F7: 750 } }),
  loc('H21', 'hostel', 'Teresa Bhawan C', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th', '5th'], nearestFC: 'F8', nearestM: 430, secondFC: 'F7', secondM: 770, d: { F8: 430, F7: 770 } }),
  loc('H22', 'hostel', 'Teresa Bhawan D', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th', '5th'], nearestFC: 'F8', nearestM: 330, secondFC: 'F7', secondM: 730, d: { F8: 330, F7: 730 } }),
  loc('H23', 'hostel', 'Shakuntala Bhawan A', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 90, secondFC: 'F7', secondM: 560, d: { F8: 90, F7: 560 } }),
  loc('H24', 'hostel', 'Shakuntala Bhawan B', Z4, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F8', nearestM: 210, secondFC: 'F4', secondM: 670, d: { F8: 210, F4: 670 } }),
  loc('H25', 'hostel', 'Atal Bhawan A1', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F4', nearestM: 150, secondFC: 'F8', secondM: 740, d: { F4: 150, F8: 740 } }),
  loc('H26', 'hostel', 'Atal Bhawan A2', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F4', nearestM: 150, secondFC: 'F8', secondM: 680, d: { F4: 150, F8: 680 } }),
  loc('H27', 'hostel', 'Milkha Bhawan A', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F7', nearestM: 520, secondFC: 'F3', secondM: 540, d: { F7: 520, F3: 540 } }),
  loc('H28', 'hostel', 'Kalpana Bhawan A', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F3', nearestM: 370, secondFC: 'F7', secondM: 390, d: { F3: 370, F7: 390 } }),
  loc('H29', 'hostel', 'Kalpana Bhawan B', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F3', nearestM: 350, secondFC: 'F7', secondM: 400, d: { F3: 350, F7: 400 } }),
  loc('H30', 'hostel', 'Sardar Bhawan A', Z2, { crossesRoad: true, floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F6', nearestM: 150, secondFC: 'F5', secondM: 280, d: { F6: 150, F5: 280 }, notes: 'Across the main road — route includes road crossing.' }),
  loc('H31', 'hostel', 'Sardar Bhawan B', Z2, { crossesRoad: true, floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F6', nearestM: 200, secondFC: 'F5', secondM: 340, d: { F6: 200, F5: 340 }, notes: 'Across the main road — route includes road crossing.' }),
  loc('H32', 'hostel', 'Atal Bhawan B', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F4', nearestM: 180, secondFC: 'F8', secondM: 650, d: { F4: 180, F8: 650 } }),
  loc('H33', 'hostel', 'Azad Bhawan A', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F4', nearestM: 310, secondFC: 'F8', secondM: 410, d: { F4: 310, F8: 410 } }),
  loc('H34', 'hostel', 'Tagore Bhawan C', Z5, { floors: ['Ground', '1st', '2nd', '3rd', '4th'], nearestFC: 'F4', nearestM: 250, secondFC: 'F8', secondM: 600, d: { F4: 250, F8: 600 } }),

  // Administrative Blocks C1, C3–C5 (C2 already above)
  loc('C1', 'admin_block', 'Student Section, Scholarship, Account, Central Library & Exam Section', Z1, { blocks: ['Harmony Hall', 'West Hall', 'Central Library', 'Exam Section'], floors: ['Ground', '1st', '2nd'] }),
  loc('C3', 'admin_block', 'Centre of International Relations & Research, Student Welfare, Alumni & PIERC', Z1, { blocks: ['East Hall', 'PIERC', 'Internship Cell'], floors: ['Ground', '1st', '2nd'] }),
  loc('C4', 'admin_block', 'HR & Administration, Doctoral Studies & Cultural Affairs', Z5, { blocks: ['HR & Admin'], floors: ['Ground', '1st', '2nd'] }),
  loc('C5', 'admin_block', 'Office of the Hostel Superintendent & Chief Rector', Z3, { blocks: ['Hostel Superintendent Office'], floors: ['Ground', '1st'] }),

  // Hospitals E1–E5
  loc('E1', 'hospital', 'Parul Ayurved Hospital', Z1, { floors: ['Ground', '1st', '2nd'] }),
  loc('E2', 'hospital', 'Parul Sevashram Hospital', Z1, { floors: ['Ground', '1st', '2nd', '3rd', '4th'] }),
  loc('E3', 'hospital', 'Khemdas Ayurved Hospital', Z5, { floors: ['Ground', '1st', '2nd'] }),
  loc('E4', 'hospital', 'Parul Institute of Homoeopathy & Research Hospital', Z5, { floors: ['Ground', '1st', '2nd'] }),
  loc('E5', 'hospital', 'Jawaharlal Nehru Homoeopathic Medical College Hospital', Z2, { crossesRoad: true, floors: ['Ground', '1st', '2nd'], notes: 'Across the main road — route includes road crossing.' }),

  // Parking P1–P8 (P4 doubles as Pick and Drop Point)
  loc('P1', 'parking', "Visitor's Parking", Z1, { floors: ['Ground'] }),
  loc('P2', 'parking', 'Staff 2-Wheeler Parking', Z1, { floors: ['Ground'] }),
  loc('P3', 'parking', 'Student 2-Wheeler Parking', Z2, { crossesRoad: true, floors: ['Ground'], notes: 'Across the main road beside Exit/Entry corridor.' }),
  loc('P4', 'pickup_point', 'Bus Parking / Pick and Drop Point (P4)', Z4, { floors: ['Ground'], deliveryPoint: 'P4 Pick & Drop Bay' }),
  loc('P5', 'parking', 'Staff 4-Wheeler Parking (P5)', Z5, { floors: ['Ground'] }),
  loc('P6', 'parking', 'Staff 4-Wheeler Parking (P6)', Z5, { floors: ['Ground'] }),
  loc('P7', 'parking', 'Staff 4-Wheeler Parking (P7)', Z5, { floors: ['Ground'] }),
  loc('P8', 'parking', 'Staff 4-Wheeler Parking (P8)', Z3, { floors: ['Ground'] }),

  // Sports Grounds G1–G10
  loc('G1', 'sports_ground', 'Sports Ground G1', Z1, { floors: ['Ground'] }),
  loc('G2', 'sports_ground', 'Sports Ground G2', Z4, { floors: ['Ground'] }),
  loc('G3', 'sports_ground', 'Multi-Purpose / Football Ground (G3)', Z1, { floors: ['Ground'] }),
  loc('G4', 'sports_ground', 'Sports Ground G4', Z3, { floors: ['Ground'] }),
  loc('G5', 'sports_ground', 'Sports Ground G5', Z4, { floors: ['Ground'] }),
  loc('G6', 'sports_ground', 'Sports Ground G6 (North)', Z5, { floors: ['Ground'] }),
  loc('G7', 'sports_ground', 'Multi-Purpose Ground (G7)', Z4, { floors: ['Ground'] }),
  loc('G8', 'sports_ground', 'Sports Ground G8', Z4, { floors: ['Ground'] }),
  loc('G9', 'sports_ground', 'Sports Ground G9', Z4, { floors: ['Ground'] }),
  loc('G10', 'sports_ground', 'Sports Ground G10', Z4, { floors: ['Ground'] }),

  // Additional Campus Landmarks from Official Map
  loc('B1', 'bank', 'Central Bank of India / Industry Collaborations & Placement Cell', Z2, { crossesRoad: true, floors: ['Ground'], notes: 'Across the main road near Entry Gate.' }),
  loc('TS', 'transport', 'Transport Services Office (TS)', Z1, { floors: ['Ground'], deliveryPoint: 'Transport Office Window' }),
  loc('T', 'temple', 'Campus Temple (T)', Z1, { floors: ['Ground'] }),
  loc('STP', 'utility', 'Sewage Treatment Plant (STP)', Z4, { floors: ['Ground'] }),
  loc('PU-EQUESTRIAN', 'sports_ground', "PU's Equestrian Horse Riding Arena", Z4, { floors: ['Ground'] }),
  loc('V1', 'security', 'Security Office (V1)', Z1, { floors: ['Ground'] }),
];

/**
 * Determine if moving between a pickup food court and delivery point crosses the main road.
 */
export function requiresRoadCrossing(pickupLoc, dropLoc) {
  const across = new Set(['A19', 'A20', 'A21', 'H30', 'H31', 'F5', 'F6', 'E5', 'P3', 'B1']);
  const pCode = String(pickupLoc?.code || '').toUpperCase();
  const dCode = String(dropLoc?.code || '').toUpperCase();
  const pAcross = Boolean(pickupLoc?.crossesRoad || across.has(pCode) || pickupLoc?.zone === Z2);
  const dAcross = Boolean(dropLoc?.crossesRoad || across.has(dCode) || dropLoc?.zone === Z2);
  return pAcross !== dAcross;
}
