// Row shapes for the tables and views the app reads.

export type Role = 'Veterinarian' | 'Rehabilitator' | 'Volunteer' | 'Admin';
export const ROLES: Role[] = ['Veterinarian', 'Rehabilitator', 'Volunteer', 'Admin'];

export type AnimalGroup = 'Bird' | 'Mammal' | 'Reptile' | 'Amphibian' | 'Fish' | 'Other';
export const ANIMAL_GROUPS: AnimalGroup[] = ['Bird', 'Mammal', 'Reptile', 'Amphibian', 'Fish', 'Other'];

export const SEXES = [
  { value: 'U', label: 'Unknown' },
  { value: 'F', label: 'Female' },
  { value: 'M', label: 'Male' },
] as const;
export const AGE_GROUPS = ['Unknown', 'Infant', 'Juvenile', 'Adult'] as const;
export const OUTCOME_TYPES = ['Released', 'Transferred', 'Deceased', 'Euthanized', 'Other'] as const;
export const CARE_STATUSES = ['Critical', 'In Treatment', 'Stable', 'Ready for Release'] as const;
export type CareStatus = (typeof CARE_STATUSES)[number];

export interface StaffMember {
  staff_id: number;
  first_name: string;
  last_name: string;
  role: Role;
  email: string;
}

export interface AnimalOverview {
  animal_id: number;
  sex: string;
  age_group: string;
  identification_notes: string | null;
  species_id: number;
  scientific_name: string;
  common_name: string | null;
  animal_group: AnimalGroup;
  case_id: number;
  intake_date: string;
  enclosure_id: number | null;
  enclosure_name: string | null;
  outcome_type: string | null;
  outcome_date: string | null;
  in_care: boolean;
  caregivers: string | null;
  next_follow_up_date: string | null;
  /** Outcome type once discharged, otherwise the clinician-set care status. */
  status: string;
  care_status: CareStatus;
  /** In care and either flagged by staff or an open follow-up is past due. */
  needs_review: boolean;
  status_updated_at: string | null;
  status_updated_by_name: string | null;
  /** A vet/rehabilitator flagged the animal for review (manual). */
  review_requested: boolean;
  /** An open follow-up is past due (automatic). */
  follow_up_overdue: boolean;
  review_note: string | null;
  review_requested_at: string | null;
  review_requested_by_name: string | null;
}

export interface EnclosureOccupancy {
  enclosure_id: number;
  enclosure_name: string;
  enclosure_type: string;
  location: string;
  capacity: number;
  occupied: number;
  available: number;
  occupants: string | null;
}

export interface FollowUp {
  treatment_id: number;
  animal_id: number;
  species_name: string;
  treatment_type: string;
  treatment_date: string;
  follow_up_due_date: string;
  is_overdue: boolean;
  staff_name: string;
}

export interface StaffWorkload extends StaffMember {
  active_animals: number;
  treatments_last_30_days: number;
  last_treatment_date: string | null;
}

export interface Treatment {
  treatment_id: number;
  animal_id: number;
  staff_id: number;
  treatment_date: string;
  treatment_type: string;
  notes: string | null;
  follow_up_due_date: string | null;
  follow_up_completed_at: string | null;
  staff_member?: Pick<StaffMember, 'first_name' | 'last_name'> | null;
}

export interface MedicationPlan {
  medication_plan_id: number;
  animal_id: number;
  medication_name: string;
  dose_amount: number;
  dose_unit: string;
  interval_hours: number;
  start_at: string;
  end_at: string | null;
}

export interface FeedingSchedule {
  schedule_id: number;
  animal_id: number;
  food_type: string;
  amount: number;
  amount_unit: string;
  interval_hours: number;
  start_at: string;
  end_at: string | null;
}

export interface HousingAssignment {
  assignment_id: number;
  animal_id: number;
  enclosure_id: number;
  start_at: string;
  end_at: string | null;
  enclosure?: Pick<EnclosureOccupancy, 'enclosure_name' | 'location'> | null;
}

/** Finder name/phone are deliberately absent: they are read via get_finder_contact(). */
export interface RescueCase {
  case_id: number;
  animal_id: number;
  intake_date: string;
  date_found: string | null;
  found_location: string;
  rescue_reason: string;
  initial_condition: string;
  initial_weight_grams: number | null;
}
export const RESCUE_CASE_COLUMNS =
  'case_id, animal_id, intake_date, date_found, found_location, rescue_reason, initial_condition, initial_weight_grams';

export interface Outcome {
  outcome_id: number;
  case_id: number;
  outcome_type: string;
  outcome_date: string;
  outcome_location: string | null;
  notes: string | null;
}

export interface CareAssignment {
  staff_id: number;
  animal_id: number;
  assigned_date: string;
  end_date: string | null;
  staff_member?: Pick<StaffMember, 'first_name' | 'last_name' | 'role'> | null;
}

export interface OutcomeSummary {
  animal_group: AnimalGroup;
  total_cases: number;
  closed_cases: number;
  released: number;
  transferred: number;
  died: number;
  release_rate_pct: number | null;
  avg_days_in_care: number | null;
}
