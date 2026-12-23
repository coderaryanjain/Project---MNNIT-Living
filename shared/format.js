const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export const price = (amount) => (amount === 0 ? 'Free' : rupees.format(amount));

// Leaving dates are plain days ("2027-05-12"), read as days in India wherever the server is.
const indianDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const dayAndMonth = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

export const dayInIndia = (date = new Date()) => indianDay.format(date);
export const plainDay = (day) => dayAndMonth.format(new Date(`${day}T00:00:00Z`));
