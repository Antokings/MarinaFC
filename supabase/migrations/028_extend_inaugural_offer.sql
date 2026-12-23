-- Extend the Inaugural offer (20% off) until 30 January 2027. It only ever moves the end date later.
-- It can also be changed any time from Admin > Pricing > Offers.
update public.offers set ends_on = date '2027-01-30'
 where label = 'Inaugural offer' and ends_on < date '2027-01-30';
