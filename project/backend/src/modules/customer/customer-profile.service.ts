import { Customer } from '../../entities/user.entity';
import { bangkokDateString } from '../../common/utils/bangkok-date';

export interface CustomerProfileView {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  id_type: 'cccd' | 'passport' | null;
  id_number: string | null;
  has_account: boolean;
  account_created_at: Date | null;
  email_verified_at: Date | null;
  wallet_balance: number;
  wallet_available: number;
}

function dateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  return bangkokDateString(value) || null;
}

/** Single source of truth for the customer profile response. */
export function toCustomerProfile(customer: Customer): CustomerProfileView {
  return {
    id: customer.id,
    full_name: customer.full_name,
    email: customer.email,
    phone: customer.phone || null,
    date_of_birth: dateOnly(customer.date_of_birth),
    id_type: customer.id_type || null,
    id_number: customer.id_number || null,
    has_account: !!customer.account_created_at,
    account_created_at: customer.account_created_at || null,
    email_verified_at: customer.email_verified_at || null,
    wallet_balance: Number(customer.wallet_balance || 0),
    wallet_available: Math.max(0, Number(customer.wallet_balance || 0) - Number(customer.wallet_reserved || 0)),
  };
}
