import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const deadlocksOr500s = new Counter('server_5xx_or_deadlocks');

export const options = {
  vus: 16,
  iterations: 80, // 80 concurrent opposite transfers across 16 VUs
  thresholds: {
    server_5xx_or_deadlocks: ['count==0'], // Zero deadlocks allowed
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4005';
const ACC_A = __ENV.ACC_A;
const ACC_B = __ENV.ACC_B;

export default function () {
  // Even VUs transfer A -> B; odd VUs transfer B -> A at the exact same millisecond
  const isEven = __VU % 2 === 0;
  const fromAccountId = isEven ? ACC_A : ACC_B;
  const toAccountId = isEven ? ACC_B : ACC_A;

  const payload = JSON.stringify({
    fromAccountId,
    toAccountId,
    amountMinor: 100, // 1.00 INR
    currency: 'INR',
    description: `Chaos test VU-${__VU} iter-${__ITER}`,
  });

  const res = http.post(`${BASE_URL}/api/transfers`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'idempotency-key': `chaos_${__VU}_${__ITER}_${Date.now()}`,
    },
  });

  if (res.status >= 500) {
    deadlocksOr500s.add(1);
  }

  check(res, {
    'no 5xx or PostgreSQL deadlock': (r) => r.status < 500,
    'settled cleanly (201)': (r) => r.status === 201,
  });
}

export function teardown() {
  const audit = http.get(`${BASE_URL}/api/transfers/trial-balance`);
  const body = audit.json();
  console.log(
    `TRIAL BALANCE AFTER CHAOS: status=${body.integrityStatus}, ledgerDriftMinor=${body.ledgerDriftMinor}, sumOfAccountBalancesMinor=${body.sumOfAccountBalancesMinor}`,
  );
}