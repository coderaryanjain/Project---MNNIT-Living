export const LIMITS = {
  name: 40,
  course: 40,
  password: 8,
  title: 60,
  description: 2000,
  price: 500000,
  photos: 5,
  message: 2000,
  wanted: 5,
  note: 200,
  review: 140,
  details: 500,
  feedback: 2000,
};

export const COLLEGE_DOMAIN = 'mnnit.ac.in';
export const isCollegeEmail = (email) => email.toLowerCase().endsWith(`@${COLLEGE_DOMAIN}`);
