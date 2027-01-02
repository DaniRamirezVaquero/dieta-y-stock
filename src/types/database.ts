
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "body_measurements": {
                  Row: {
                    "biceps_left_cm": number | null,"biceps_right_cm": number | null,"body_fat_pct": number | null,"bone_mass_kg": number | null,"chest_cm": number | null,"created_at": string,"device_bmr_kcal": number | null,"glute_cm": number | null,"hip_cm": number | null,"household_id": string,"id": string,"measured_on": string,"muscle_mass_kg": number | null,"notes": string | null,"quad_left_cm": number | null,"quad_right_cm": number | null,"source": Database["public"]['Enums']["measurement_source"],"user_id": string,"visceral_fat": number | null,"visit": boolean,"waist_cm": number | null,"water_pct": number | null,"weight_kg": number
                  }
                  ComputedFields: never
                  Insert: {
                    "biceps_left_cm"?: number | null,"biceps_right_cm"?: number | null,"body_fat_pct"?: number | null,"bone_mass_kg"?: number | null,"chest_cm"?: number | null,"created_at"?: string,"device_bmr_kcal"?: number | null,"glute_cm"?: number | null,"hip_cm"?: number | null,"household_id": string,"id"?: string,"measured_on": string,"muscle_mass_kg"?: number | null,"notes"?: string | null,"quad_left_cm"?: number | null,"quad_right_cm"?: number | null,"source"?: Database["public"]['Enums']["measurement_source"],"user_id": string,"visceral_fat"?: number | null,"visit"?: boolean,"waist_cm"?: number | null,"water_pct"?: number | null,"weight_kg": number
                  }
                  Update: {
                    "biceps_left_cm"?: number | null,"biceps_right_cm"?: number | null,"body_fat_pct"?: number | null,"bone_mass_kg"?: number | null,"chest_cm"?: number | null,"created_at"?: string,"device_bmr_kcal"?: number | null,"glute_cm"?: number | null,"hip_cm"?: number | null,"household_id"?: string,"id"?: string,"measured_on"?: string,"muscle_mass_kg"?: number | null,"notes"?: string | null,"quad_left_cm"?: number | null,"quad_right_cm"?: number | null,"source"?: Database["public"]['Enums']["measurement_source"],"user_id"?: string,"visceral_fat"?: number | null,"visit"?: boolean,"waist_cm"?: number | null,"water_pct"?: number | null,"weight_kg"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "body_measurements_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "body_measurements_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"cooking_batch_meals": {
                  Row: {
                    "batch_id": string,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string
                  }
                  Update: {
                    "batch_id"?: string,"household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"plan_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cooking_batch_meals_batch_fkey"
      columns: ["household_id","batch_id"]
isOneToOne: false
      referencedRelation: "cooking_batches"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "cooking_batch_meals_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"cooking_batches": {
                  Row: {
                    "cook_on": string,"created_at": string,"dish_id": string,"household_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cook_on": string,"created_at"?: string,"dish_id": string,"household_id": string,"id"?: string
                  }
                  Update: {
                    "cook_on"?: string,"created_at"?: string,"dish_id"?: string,"household_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cooking_batches_dish_fkey"
      columns: ["household_id","dish_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "cooking_batches_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"daily_activity": {
                  Row: {
                    "active_kcal": number | null,"day": string,"household_id": string,"id": string,"steps": number | null,"total_kcal": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_kcal"?: number | null,"day": string,"household_id": string,"id"?: string,"steps"?: number | null,"total_kcal"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active_kcal"?: number | null,"day"?: string,"household_id"?: string,"id"?: string,"steps"?: number | null,"total_kcal"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_activity_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "daily_activity_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"diet_import_chunks": {
                  Row: {
                    "answer": string | null,"attempts": number,"error": string | null,"household_id": string,"id": string,"job_id": string,"kind": string,"model": string | null,"position": number,"retry_after": string | null,"status": string,"updated_at": string,"week": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answer"?: string | null,"attempts"?: number,"error"?: string | null,"household_id": string,"id"?: string,"job_id": string,"kind": string,"model"?: string | null,"position"?: number,"retry_after"?: string | null,"status"?: string,"updated_at"?: string,"week"?: number | null
                  }
                  Update: {
                    "answer"?: string | null,"attempts"?: number,"error"?: string | null,"household_id"?: string,"id"?: string,"job_id"?: string,"kind"?: string,"model"?: string | null,"position"?: number,"retry_after"?: string | null,"status"?: string,"updated_at"?: string,"week"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_import_chunks_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_import_chunks_job_fkey"
      columns: ["household_id","job_id"]
isOneToOne: false
      referencedRelation: "diet_import_jobs"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"diet_import_drafts": {
                  Row: {
                    "created_at": string,"created_by": string,"household_id": string,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"household_id": string,"text": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"household_id"?: string,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_import_drafts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_import_jobs": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_import_jobs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_option_items": {
                  Row: {
                    "alt_group": number | null,"amount": number | null,"dish_id": string | null,"food_id": string | null,"household_id": string,"id": string,"main_role": string | null,"option_id": string,"position": number,"selected": boolean,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_group"?: number | null,"amount"?: number | null,"dish_id"?: string | null,"food_id"?: string | null,"household_id": string,"id"?: string,"main_role"?: string | null,"option_id": string,"position"?: number,"selected"?: boolean,"unit_id"?: string | null
                  }
                  Update: {
                    "alt_group"?: number | null,"amount"?: number | null,"dish_id"?: string | null,"food_id"?: string | null,"household_id"?: string,"id"?: string,"main_role"?: string | null,"option_id"?: string,"position"?: number,"selected"?: boolean,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_option_items_dish_fkey"
      columns: ["household_id","dish_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diet_option_items_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diet_option_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_option_items_option_fkey"
      columns: ["household_id","option_id"]
isOneToOne: false
      referencedRelation: "diet_options"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diet_option_items_unit_fkey"
      columns: ["food_id","unit_id"]
isOneToOne: false
      referencedRelation: "food_units"
      referencedColumns: ["food_id","id"]
    }
                  ]
                },"diet_options": {
                  Row: {
                    "description": string | null,"household_id": string,"id": string,"is_own": boolean,"name": string,"own_option_id": string | null,"position": number,"selected": boolean,"slot_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string | null,"household_id": string,"id"?: string,"is_own"?: boolean,"name": string,"own_option_id"?: string | null,"position"?: number,"selected"?: boolean,"slot_id": string
                  }
                  Update: {
                    "description"?: string | null,"household_id"?: string,"id"?: string,"is_own"?: boolean,"name"?: string,"own_option_id"?: string | null,"position"?: number,"selected"?: boolean,"slot_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_options_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "diet_options_own_option_fkey"
      columns: ["household_id","own_option_id"]
isOneToOne: false
      referencedRelation: "own_options"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diet_options_slot_fkey"
      columns: ["household_id","slot_id"]
isOneToOne: false
      referencedRelation: "diet_slots"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"diet_slots": {
                  Row: {
                    "diet_id": string,"household_id": string,"id": string,"is_free": boolean,"meal": Database["public"]['Enums']["meal_type"],"week": number | null,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "diet_id": string,"household_id": string,"id"?: string,"is_free"?: boolean,"meal": Database["public"]['Enums']["meal_type"],"week"?: number | null,"weekday"?: number | null
                  }
                  Update: {
                    "diet_id"?: string,"household_id"?: string,"id"?: string,"is_free"?: boolean,"meal"?: Database["public"]['Enums']["meal_type"],"week"?: number | null,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_slots_diet_fkey"
      columns: ["household_id","diet_id"]
isOneToOne: false
      referencedRelation: "diets"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diet_slots_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"diet_week_shifts": {
                  Row: {
                    "created_at": string,"diet_id": string,"from_monday": string,"household_id": string,"id": string,"week": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"diet_id": string,"from_monday": string,"household_id": string,"id"?: string,"week": number
                  }
                  Update: {
                    "created_at"?: string,"diet_id"?: string,"from_monday"?: string,"household_id"?: string,"id"?: string,"week"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "diet_week_shifts_diet_fkey"
      columns: ["household_id","diet_id"]
isOneToOne: false
      referencedRelation: "diets"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diet_week_shifts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"diets": {
                  Row: {
                    "breakfast_coffee_food_id": string | null,"breakfast_drink_chosen": boolean,"breakfast_milk_food_id": string | null,"breakfast_milk_g": number,"created_at": string,"first_meal": Database["public"]['Enums']["meal_type"],"household_id": string,"id": string,"name": string,"rotation_weeks": number,"starts_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "breakfast_coffee_food_id"?: string | null,"breakfast_drink_chosen"?: boolean,"breakfast_milk_food_id"?: string | null,"breakfast_milk_g"?: number,"created_at"?: string,"first_meal"?: Database["public"]['Enums']["meal_type"],"household_id": string,"id"?: string,"name": string,"rotation_weeks"?: number,"starts_on": string
                  }
                  Update: {
                    "breakfast_coffee_food_id"?: string | null,"breakfast_drink_chosen"?: boolean,"breakfast_milk_food_id"?: string | null,"breakfast_milk_g"?: number,"created_at"?: string,"first_meal"?: Database["public"]['Enums']["meal_type"],"household_id"?: string,"id"?: string,"name"?: string,"rotation_weeks"?: number,"starts_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diets_breakfast_coffee_fkey"
      columns: ["household_id","breakfast_coffee_food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diets_breakfast_milk_fkey"
      columns: ["household_id","breakfast_milk_food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "diets_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"day_cutoffs": {
                  Row: {
                    "household_id": string,"id": string,"starts_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"id"?: string,"starts_at"?: string,"user_id": string
                  }
                  Update: {
                    "household_id"?: string,"id"?: string,"starts_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "day_cutoffs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "day_cutoffs_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"dish_ingredients": {
                  Row: {
                    "amount": number | null,"basis": Database["public"]['Enums']["quantity_basis"] | null,"counts_kcal": boolean,"dish_id": string,"food_id": string,"household_id": string,"id": string,"max_amount": number | null,"min_amount": number | null,"position": number,"role": Database["public"]['Enums']["ingredient_role"],"share_pct": number,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"basis"?: Database["public"]['Enums']["quantity_basis"] | null,"counts_kcal"?: boolean,"dish_id": string,"food_id": string,"household_id": string,"id"?: string,"max_amount"?: number | null,"min_amount"?: number | null,"position"?: number,"role": Database["public"]['Enums']["ingredient_role"],"share_pct"?: number,"unit_id"?: string | null
                  }
                  Update: {
                    "amount"?: number | null,"basis"?: Database["public"]['Enums']["quantity_basis"] | null,"counts_kcal"?: boolean,"dish_id"?: string,"food_id"?: string,"household_id"?: string,"id"?: string,"max_amount"?: number | null,"min_amount"?: number | null,"position"?: number,"role"?: Database["public"]['Enums']["ingredient_role"],"share_pct"?: number,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "dish_ingredients_dish_fkey"
      columns: ["household_id","dish_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "dish_ingredients_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "dish_ingredients_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dish_ingredients_unit_fkey"
      columns: ["food_id","unit_id"]
isOneToOne: false
      referencedRelation: "food_units"
      referencedColumns: ["food_id","id"]
    }
                  ]
                },"dishes": {
                  Row: {
                    "batch_friendly": boolean,"created_at": string,"fixed_proportion": boolean,"fridge_days": number,"household_id": string,"id": string,"name": string,"reference_g": number | null,"steps": (string)[],"total_max_g": number | null,"total_min_g": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_friendly"?: boolean,"created_at"?: string,"fixed_proportion"?: boolean,"fridge_days"?: number,"household_id": string,"id"?: string,"name": string,"reference_g"?: number | null,"steps"?: (string)[],"total_max_g"?: number | null,"total_min_g"?: number | null
                  }
                  Update: {
                    "batch_friendly"?: boolean,"created_at"?: string,"fixed_proportion"?: boolean,"fridge_days"?: number,"household_id"?: string,"id"?: string,"name"?: string,"reference_g"?: number | null,"steps"?: (string)[],"total_max_g"?: number | null,"total_min_g"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "dishes_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"extra_meal_items": {
                  Row: {
                    "extra_meal_id": string,"food_id": string,"grams": number,"household_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "extra_meal_id": string,"food_id": string,"grams": number,"household_id": string,"user_id": string
                  }
                  Update: {
                    "extra_meal_id"?: string,"food_id"?: string,"grams"?: number,"household_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "extra_meal_items_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "extra_meal_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "extra_meal_items_person_fkey"
      columns: ["household_id","extra_meal_id","user_id"]
isOneToOne: false
      referencedRelation: "extra_meal_people"
      referencedColumns: ["household_id","extra_meal_id","user_id"]
    }
                  ]
                },"extra_meal_people": {
                  Row: {
                    "carbs_g": number | null,"confirmed_at": string | null,"estimate_source": string | null,"estimate_text": string | null,"extra_meal_id": string,"fat_g": number | null,"household_id": string,"kcal": number | null,"missing": NonNullable<Json>,"protein_g": number | null,"source": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "carbs_g"?: number | null,"confirmed_at"?: string | null,"estimate_source"?: string | null,"estimate_text"?: string | null,"extra_meal_id": string,"fat_g"?: number | null,"household_id": string,"kcal"?: number | null,"missing"?: NonNullable<Json>,"protein_g"?: number | null,"source": string,"user_id": string
                  }
                  Update: {
                    "carbs_g"?: number | null,"confirmed_at"?: string | null,"estimate_source"?: string | null,"estimate_text"?: string | null,"extra_meal_id"?: string,"fat_g"?: number | null,"household_id"?: string,"kcal"?: number | null,"missing"?: NonNullable<Json>,"protein_g"?: number | null,"source"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "extra_meal_people_extra_fkey"
      columns: ["household_id","extra_meal_id"]
isOneToOne: false
      referencedRelation: "extra_meals"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "extra_meal_people_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"extra_meals": {
                  Row: {
                    "away": boolean,"created_at": string,"created_by": string | null,"household_id": string,"id": string,"meal_time": string,"name": string | null,"plan_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "away"?: boolean,"created_at"?: string,"created_by"?: string | null,"household_id": string,"id"?: string,"meal_time": string,"name"?: string | null,"plan_date": string
                  }
                  Update: {
                    "away"?: boolean,"created_at"?: string,"created_by"?: string | null,"household_id"?: string,"id"?: string,"meal_time"?: string,"name"?: string | null,"plan_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "extra_meals_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"food_exclusions": {
                  Row: {
                    "created_at": string,"food_id": string,"household_id": string,"substitute_food_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"food_id": string,"household_id": string,"substitute_food_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"food_id"?: string,"household_id"?: string,"substitute_food_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "food_exclusions_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "food_exclusions_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    },{
      foreignKeyName: "food_exclusions_substitute_fkey"
      columns: ["household_id","substitute_food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"food_presence": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"food_id": string,"household_id": string,"in_stock": boolean,"list_week": string | null,"want_qty": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"food_id": string,"household_id": string,"in_stock": boolean,"list_week"?: string | null,"want_qty"?: number | null
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"food_id"?: string,"household_id"?: string,"in_stock"?: boolean,"list_week"?: string | null,"want_qty"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "food_presence_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: true
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "food_presence_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"food_units": {
                  Row: {
                    "food_id": string,"grams": number,"household_id": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "food_id": string,"grams": number,"household_id": string,"id"?: string,"name": string
                  }
                  Update: {
                    "food_id"?: string,"grams"?: number,"household_id"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "food_units_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "food_units_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"food_products": {
                  Row: {
                    "created_at": string,"food_id": string,"household_id": string,"product_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"food_id": string,"household_id": string,"product_id": string
                  }
                  Update: {
                    "created_at"?: string,"food_id"?: string,"household_id"?: string,"product_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "food_products_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "food_products_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "mercadona_products"
      referencedColumns: ["id"]
    }
                  ]
                },"food_swaps": {
                  Row: {
                    "accepted": boolean,"food_id": string,"household_id": string,"id": string,"rejected_grams": number,"use_food_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted": boolean,"food_id": string,"household_id": string,"id"?: string,"rejected_grams"?: number,"use_food_id": string
                  }
                  Update: {
                    "accepted"?: boolean,"food_id"?: string,"household_id"?: string,"id"?: string,"rejected_grams"?: number,"use_food_id"?: string
                  }
                  Relationships: []
                },"foods": {
                  Row: {
                    "equivalence_group": string | null,
                    "carbs_100g": number,"category": Database["public"]['Enums']["food_category"],"created_at": string,"default_location": Database["public"]['Enums']["storage_location"],"default_store": Database["public"]['Enums']["store_kind"],"fat_100g": number,"has_alcohol": boolean,"household_id": string,"id": string,"household_unit": string | null,"is_household": boolean,"is_pantry_staple": boolean,"kcal_100g": number,"keeping": Database["public"]['Enums']["food_keeping"],"main_kind": Database["public"]['Enums']["main_kind"] | null,"max_serving_g": number | null,"mercadona_product_id": string | null,"name": string,"open_days": number | null,"opens": boolean | null,"open_unit_id": string | null,"opened_location": Database["public"]['Enums']["storage_location"] | null,"portion_step_g": number | null,"portion_unit_id": string | null,"protein_100g": number,"purchase_step_g": number | null,"purchase_unit_id": string | null,"restock_at": number | null,"restock_qty": number | null,"stock_mode": Database["public"]['Enums']["food_stock_mode"],"thaw_needed": boolean,"thaw_yield": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "equivalence_group"?: string | null,
                    "carbs_100g": number,"category": Database["public"]['Enums']["food_category"],"created_at"?: string,"default_location": Database["public"]['Enums']["storage_location"],"default_store": Database["public"]['Enums']["store_kind"],"fat_100g": number,"has_alcohol"?: boolean,"household_id": string,"id"?: string,"household_unit"?: string | null,"is_household"?: boolean,"is_pantry_staple"?: boolean,"kcal_100g": number,"keeping"?: Database["public"]['Enums']["food_keeping"],"main_kind"?: Database["public"]['Enums']["main_kind"] | null,"max_serving_g"?: number | null,"mercadona_product_id"?: string | null,"name": string,"open_days"?: number | null,"opens"?: boolean | null,"open_unit_id"?: string | null,"opened_location"?: Database["public"]['Enums']["storage_location"] | null,"portion_step_g"?: number | null,"portion_unit_id"?: string | null,"protein_100g": number,"purchase_step_g"?: number | null,"purchase_unit_id"?: string | null,"restock_at"?: number | null,"restock_qty"?: number | null,"stock_mode"?: Database["public"]['Enums']["food_stock_mode"],"thaw_needed"?: boolean,"thaw_yield"?: number | null
                  }
                  Update: {
                    "equivalence_group"?: string | null,
                    "carbs_100g"?: number,"category"?: Database["public"]['Enums']["food_category"],"created_at"?: string,"default_location"?: Database["public"]['Enums']["storage_location"],"default_store"?: Database["public"]['Enums']["store_kind"],"fat_100g"?: number,"has_alcohol"?: boolean,"household_id"?: string,"id"?: string,"household_unit"?: string | null,"is_household"?: boolean,"is_pantry_staple"?: boolean,"kcal_100g"?: number,"keeping"?: Database["public"]['Enums']["food_keeping"],"main_kind"?: Database["public"]['Enums']["main_kind"] | null,"max_serving_g"?: number | null,"mercadona_product_id"?: string | null,"name"?: string,"open_days"?: number | null,"opens"?: boolean | null,"open_unit_id"?: string | null,"opened_location"?: Database["public"]['Enums']["storage_location"] | null,"portion_step_g"?: number | null,"portion_unit_id"?: string | null,"protein_100g"?: number,"purchase_step_g"?: number | null,"purchase_unit_id"?: string | null,"restock_at"?: number | null,"restock_qty"?: number | null,"stock_mode"?: Database["public"]['Enums']["food_stock_mode"],"thaw_needed"?: boolean,"thaw_yield"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "foods_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "foods_mercadona_product_id_fkey"
      columns: ["mercadona_product_id"]
isOneToOne: false
      referencedRelation: "mercadona_products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "foods_portion_unit_fkey"
      columns: ["id","portion_unit_id"]
isOneToOne: false
      referencedRelation: "food_units"
      referencedColumns: ["food_id","id"]
    },{
      foreignKeyName: "foods_purchase_unit_fkey"
      columns: ["id","purchase_unit_id"]
isOneToOne: false
      referencedRelation: "food_units"
      referencedColumns: ["food_id","id"]
    }
                  ]
                },"gemini_calls": {
                  Row: {
                    "called_at": string,"chunk_id": string,"duration_ms": number | null,"household_id": string,"http_status": number | null,"id": number,"job_id": string,"model": string,"outcome": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "called_at"?: string,"chunk_id": string,"duration_ms"?: number | null,"household_id": string,"http_status"?: number | null,"id"?: never,"job_id": string,"model": string,"outcome"?: string | null
                  }
                  Update: {
                    "called_at"?: string,"chunk_id"?: string,"duration_ms"?: number | null,"household_id"?: string,"http_status"?: number | null,"id"?: never,"job_id"?: string,"model"?: string,"outcome"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gemini_calls_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "color": string,"display_name": string,"household_id": string,"joined_at": string,"role": Database["public"]['Enums']["household_role"],"shares_progress": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"display_name": string,"household_id": string,"joined_at"?: string,"role": Database["public"]['Enums']["household_role"],"shares_progress"?: boolean,"user_id": string
                  }
                  Update: {
                    "color"?: string,"display_name"?: string,"household_id"?: string,"joined_at"?: string,"role"?: Database["public"]['Enums']["household_role"],"shares_progress"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"invite_code": string,"name": string,"shopping_margin_pct": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"invite_code"?: string,"name": string,"shopping_margin_pct"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"invite_code"?: string,"name"?: string,"shopping_margin_pct"?: number
                  }
                  Relationships: [
                    
                  ]
                },"day_compensations": {
                  Row: {
                    "choice": string | null,"compensation": Json | null,"household_id": string,"plan_date": string,"shown_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "choice"?: string | null,"compensation"?: Json | null,"household_id": string,"plan_date": string,"shown_at"?: string,"user_id": string
                  }
                  Update: {
                    "choice"?: string | null,"compensation"?: Json | null,"household_id"?: string,"plan_date"?: string,"shown_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "day_compensations_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"meal_additions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"food_id": string,"grams": number,"household_id": string,"id": string,"kind": Database["public"]['Enums']["meal_addition_kind"],"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"proposed": boolean,"replaces_meal": boolean | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"food_id": string,"grams": number,"household_id": string,"id"?: string,"kind": Database["public"]['Enums']["meal_addition_kind"],"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"proposed"?: boolean,"replaces_meal"?: boolean | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"food_id"?: string,"grams"?: number,"household_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["meal_addition_kind"],"meal"?: Database["public"]['Enums']["meal_type"],"plan_date"?: string,"proposed"?: boolean,"replaces_meal"?: boolean | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_additions_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "meal_additions_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"meal_confirmations": {
                  Row: {
                    "confirmed_by": string | null,"created_at": string,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"missing": NonNullable<Json>,"plan_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_by"?: string | null,"created_at"?: string,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"missing"?: NonNullable<Json>,"plan_date": string
                  }
                  Update: {
                    "confirmed_by"?: string | null,"created_at"?: string,"household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"missing"?: NonNullable<Json>,"plan_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_confirmations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_defaults": {
                  Row: {
                    "basis": (string)[],"cooked": Json | null,"household_id": string,"lines": NonNullable<Json>,"meal": Database["public"]['Enums']["meal_type"],"people": NonNullable<Json>,"plan_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basis"?: (string)[],"cooked"?: Json | null,"household_id": string,"lines"?: NonNullable<Json>,"meal": Database["public"]['Enums']["meal_type"],"people": NonNullable<Json>,"plan_date": string,"updated_at"?: string
                  }
                  Update: {
                    "basis"?: (string)[],"cooked"?: Json | null,"household_id"?: string,"lines"?: NonNullable<Json>,"meal"?: Database["public"]['Enums']["meal_type"],"people"?: NonNullable<Json>,"plan_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_defaults_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_estimate_calls": {
                  Row: {
                    "called_at": string,"household_id": string,"id": number,"model": string,"outcome": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "called_at"?: string,"household_id": string,"id"?: never,"model": string,"outcome"?: string | null
                  }
                  Update: {
                    "called_at"?: string,"household_id"?: string,"id"?: never,"model"?: string,"outcome"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_estimate_calls_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_logs": {
                  Row: {
                    "auto_confirmed": boolean,"away_size": Database["public"]['Enums']["away_size"] | null,"carbs_g": number | null,"detail": Json | null,"estimate_source": string | null,"estimate_text": string | null,"fat_g": number | null,"finished": NonNullable<Json>,"from_pot": boolean,"household_id": string,"kcal": number | null,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"protein_g": number | null,"status": Database["public"]['Enums']["meal_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_confirmed"?: boolean,"away_size"?: Database["public"]['Enums']["away_size"] | null,"carbs_g"?: number | null,"detail"?: Json | null,"estimate_source"?: string | null,"estimate_text"?: string | null,"fat_g"?: number | null,"finished"?: NonNullable<Json>,"from_pot"?: boolean,"household_id": string,"kcal"?: number | null,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"protein_g"?: number | null,"status": Database["public"]['Enums']["meal_status"],"user_id": string
                  }
                  Update: {
                    "auto_confirmed"?: boolean,"away_size"?: Database["public"]['Enums']["away_size"] | null,"carbs_g"?: number | null,"detail"?: Json | null,"estimate_source"?: string | null,"estimate_text"?: string | null,"fat_g"?: number | null,"finished"?: NonNullable<Json>,"from_pot"?: boolean,"household_id"?: string,"kcal"?: number | null,"meal"?: Database["public"]['Enums']["meal_type"],"plan_date"?: string,"protein_g"?: number | null,"status"?: Database["public"]['Enums']["meal_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_logs_confirmation_fkey"
      columns: ["household_id","plan_date","meal"]
isOneToOne: false
      referencedRelation: "meal_confirmations"
      referencedColumns: ["household_id","plan_date","meal"]
    },{
      foreignKeyName: "meal_logs_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"meal_needs": {
                  Row: {
                    "diner_ids": (string)[],"dish_ids": (string)[],"food_grams": NonNullable<Json>,"food_ids": (string)[],"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"need_date": string,"shake_user_ids": (string)[],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "diner_ids"?: (string)[],"dish_ids"?: (string)[],"food_grams"?: NonNullable<Json>,"food_ids"?: (string)[],"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"need_date": string,"shake_user_ids"?: (string)[],"updated_at"?: string
                  }
                  Update: {
                    "diner_ids"?: (string)[],"dish_ids"?: (string)[],"food_grams"?: NonNullable<Json>,"food_ids"?: (string)[],"household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"need_date"?: string,"shake_user_ids"?: (string)[],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_needs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_times": {
                  Row: {
                    "at": string,"day_kind": Database["public"]['Enums']["day_kind"],"household_id": string,"id": string,"meal": Database["public"]['Enums']["meal_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"day_kind": Database["public"]['Enums']["day_kind"],"household_id": string,"id"?: string,"meal": Database["public"]['Enums']["meal_type"],"user_id": string
                  }
                  Update: {
                    "at"?: string,"day_kind"?: Database["public"]['Enums']["day_kind"],"household_id"?: string,"id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_times_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_times_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"mercadona_categories": {
                  Row: {
                    "id": number,"name": string,"position": number | null,"root_id": number,"root_name": string | null,"seen_at": string,"synced_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id": number,"name": string,"position"?: number | null,"root_id": number,"root_name"?: string | null,"seen_at"?: string,"synced_at"?: string | null
                  }
                  Update: {
                    "id"?: number,"name"?: string,"position"?: number | null,"root_id"?: number,"root_name"?: string | null,"seen_at"?: string,"synced_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"mercadona_products": {
                  Row: {
                    "approx_size": boolean,"category_id": number | null,"display_name": string,"drained_weight": number | null,"ean": string | null,"id": string,"is_pack": boolean,"pack_size": number | null,"packaging": string | null,"published": boolean,"search_name": string,"seen_at": string,"size_format": string | null,"thumbnail_url": string | null,"total_units": number | null,"unit_name": string | null,"unit_size": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approx_size"?: boolean,"category_id"?: number | null,"display_name": string,"drained_weight"?: number | null,"ean"?: string | null,"id": string,"is_pack"?: boolean,"pack_size"?: number | null,"packaging"?: string | null,"published"?: boolean,"search_name": string,"seen_at"?: string,"size_format"?: string | null,"thumbnail_url"?: string | null,"total_units"?: number | null,"unit_name"?: string | null,"unit_size"?: number | null
                  }
                  Update: {
                    "approx_size"?: boolean,"category_id"?: number | null,"display_name"?: string,"drained_weight"?: number | null,"ean"?: string | null,"id"?: string,"is_pack"?: boolean,"pack_size"?: number | null,"packaging"?: string | null,"published"?: boolean,"search_name"?: string,"seen_at"?: string,"size_format"?: string | null,"thumbnail_url"?: string | null,"total_units"?: number | null,"unit_name"?: string | null,"unit_size"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"notification_log": {
                  Row: {
                    "claimed_at": string,"cleared_at": string | null,"failed": number,"household_id": string,"id": number,"kind": Database["public"]['Enums']["notification_kind"],"meal": Database["public"]['Enums']["meal_type"] | null,"meal_date": string,"sent": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string,"cleared_at"?: string | null,"failed"?: number,"household_id": string,"id"?: never,"kind": Database["public"]['Enums']["notification_kind"],"meal"?: Database["public"]['Enums']["meal_type"] | null,"meal_date": string,"sent"?: number,"user_id": string
                  }
                  Update: {
                    "claimed_at"?: string,"cleared_at"?: string | null,"failed"?: number,"household_id"?: string,"id"?: never,"kind"?: Database["public"]['Enums']["notification_kind"],"meal"?: Database["public"]['Enums']["meal_type"] | null,"meal_date"?: string,"sent"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_log_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_settings": {
                  Row: {
                    "auto_confirm_enabled": boolean,"cooking_enabled": boolean,"cooking_lead_min": number,"household_id": string,"missing_enabled": boolean,"missing_morning_time": string,"missing_time": string,"shake_enabled": boolean,"thaw_enabled": boolean,"progress_review_enabled": boolean,"thaw_out_enabled": boolean,"thaw_time": string,"time_zone": string,"updated_at": string,"user_id": string,"weigh_enabled": boolean,"weigh_weekday_time": string,"weigh_weekend_time": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_confirm_enabled"?: boolean,"cooking_enabled"?: boolean,"cooking_lead_min"?: number,"household_id": string,"missing_enabled"?: boolean,"missing_morning_time"?: string,"missing_time"?: string,"shake_enabled"?: boolean,"thaw_enabled"?: boolean,"progress_review_enabled"?: boolean,"thaw_out_enabled"?: boolean,"thaw_time"?: string,"time_zone"?: string,"updated_at"?: string,"user_id": string,"weigh_enabled"?: boolean,"weigh_weekday_time"?: string,"weigh_weekend_time"?: string
                  }
                  Update: {
                    "auto_confirm_enabled"?: boolean,"cooking_enabled"?: boolean,"cooking_lead_min"?: number,"household_id"?: string,"missing_enabled"?: boolean,"missing_morning_time"?: string,"missing_time"?: string,"shake_enabled"?: boolean,"thaw_enabled"?: boolean,"progress_review_enabled"?: boolean,"thaw_out_enabled"?: boolean,"thaw_time"?: string,"time_zone"?: string,"updated_at"?: string,"user_id"?: string,"weigh_enabled"?: boolean,"weigh_weekday_time"?: string,"weigh_weekend_time"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_settings_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_settings_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: true
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"own_option_items": {
                  Row: {
                    "amount": number | null,"dish_id": string | null,"food_id": string | null,"household_id": string,"id": string,"main_role": string | null,"option_id": string,"position": number,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"dish_id"?: string | null,"food_id"?: string | null,"household_id": string,"id"?: string,"main_role"?: string | null,"option_id": string,"position"?: number,"unit_id"?: string | null
                  }
                  Update: {
                    "amount"?: number | null,"dish_id"?: string | null,"food_id"?: string | null,"household_id"?: string,"id"?: string,"main_role"?: string | null,"option_id"?: string,"position"?: number,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "own_option_items_dish_fkey"
      columns: ["household_id","dish_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "own_option_items_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "own_option_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "own_option_items_option_fkey"
      columns: ["household_id","option_id"]
isOneToOne: false
      referencedRelation: "own_options"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "own_option_items_unit_fkey"
      columns: ["food_id","unit_id"]
isOneToOne: false
      referencedRelation: "food_units"
      referencedColumns: ["food_id","id"]
    }
                  ]
                },"own_options": {
                  Row: {
                    "created_at": string,"description": string | null,"household_id": string,"id": string,"light_dinner": boolean,"meal": Database["public"]['Enums']["meal_type"],"name": string,"name_key": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"household_id": string,"id"?: string,"light_dinner"?: boolean,"meal": Database["public"]['Enums']["meal_type"],"name": string,"name_key"?: never,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"household_id"?: string,"id"?: string,"light_dinner"?: boolean,"meal"?: Database["public"]['Enums']["meal_type"],"name"?: string,"name_key"?: never,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "own_options_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"person_profiles": {
                  Row: {
                    "activity_level": Database["public"]['Enums']["activity_level"],"birth_date": string,"fat_g_per_kg": number,"goal": Database["public"]['Enums']["body_goal"],"goal_adjustment_pct": number,"height_cm": number,"household_id": string,"kcal_correction": number,"kcal_correction_on": string | null,"kcal_proposal_on": string | null,"lunch_share_pct": number,"next_review_on": string | null,"protein_g_per_kg": number,"protein_min_g_per_kg": number,"sex": Database["public"]['Enums']["sex"],"shake_dose_g": number,"shake_enabled": boolean,"shake_food_id": string | null,"shake_meal": Database["public"]['Enums']["meal_type"],"shake_replaces_meal": boolean,"target_mode": string,"target_offer_kcal": number | null,"updated_at": string,"use_health_activity": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_level"?: Database["public"]['Enums']["activity_level"],"birth_date": string,"fat_g_per_kg"?: number,"goal"?: Database["public"]['Enums']["body_goal"],"goal_adjustment_pct"?: number,"height_cm": number,"household_id": string,"kcal_correction"?: number,"kcal_correction_on"?: string | null,"kcal_proposal_on"?: string | null,"lunch_share_pct"?: number,"next_review_on"?: string | null,"protein_g_per_kg"?: number,"protein_min_g_per_kg"?: number,"sex": Database["public"]['Enums']["sex"],"shake_dose_g"?: number,"shake_enabled"?: boolean,"shake_food_id"?: string | null,"shake_meal"?: Database["public"]['Enums']["meal_type"],"shake_replaces_meal"?: boolean,"target_mode"?: string,"target_offer_kcal"?: number | null,"updated_at"?: string,"use_health_activity"?: boolean,"user_id": string
                  }
                  Update: {
                    "activity_level"?: Database["public"]['Enums']["activity_level"],"birth_date"?: string,"fat_g_per_kg"?: number,"goal"?: Database["public"]['Enums']["body_goal"],"goal_adjustment_pct"?: number,"height_cm"?: number,"household_id"?: string,"kcal_correction"?: number,"kcal_correction_on"?: string | null,"kcal_proposal_on"?: string | null,"lunch_share_pct"?: number,"next_review_on"?: string | null,"protein_g_per_kg"?: number,"protein_min_g_per_kg"?: number,"sex"?: Database["public"]['Enums']["sex"],"shake_dose_g"?: number,"shake_enabled"?: boolean,"shake_food_id"?: string | null,"shake_meal"?: Database["public"]['Enums']["meal_type"],"shake_replaces_meal"?: boolean,"target_mode"?: string,"target_offer_kcal"?: number | null,"updated_at"?: string,"use_health_activity"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "person_profiles_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "person_profiles_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: true
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    },{
      foreignKeyName: "person_profiles_shake_food_fkey"
      columns: ["household_id","shake_food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"plan_away": {
                  Row: {
                    "household_id": string,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"user_id": string
                  }
                  Update: {
                    "household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"plan_date"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_away_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"plan_away_rules": {
                  Row: {
                    "created_at": string,"ends_on": string | null,"household_id": string,"id": string,"meal": Database["public"]['Enums']["meal_type"],"starts_on": string,"user_id": string,"weekdays": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_on"?: string | null,"household_id": string,"id"?: string,"meal": Database["public"]['Enums']["meal_type"],"starts_on": string,"user_id": string,"weekdays": (number)[]
                  }
                  Update: {
                    "created_at"?: string,"ends_on"?: string | null,"household_id"?: string,"id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"starts_on"?: string,"user_id"?: string,"weekdays"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_away_rules_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"plan_away_skips": {
                  Row: {
                    "household_id": string,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"meal": Database["public"]['Enums']["meal_type"],"plan_date": string,"user_id": string
                  }
                  Update: {
                    "household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"plan_date"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_away_skips_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"plan_choices": {
                  Row: {
                    "from_date": string | null,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"option_id": string,"plan_date": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "from_date"?: string | null,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"option_id": string,"plan_date": string,"updated_at"?: string
                  }
                  Update: {
                    "from_date"?: string | null,"household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"option_id"?: string,"plan_date"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_choices_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plan_choices_option_fkey"
      columns: ["household_id","option_id"]
isOneToOne: false
      referencedRelation: "diet_options"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"plan_person_choices": {
                  Row: {
                    "from_date": string | null,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"option_id": string,"plan_date": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "from_date"?: string | null,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"option_id": string,"plan_date": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "from_date"?: string | null,"household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"option_id"?: string,"plan_date"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plan_person_choices_member_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    },{
      foreignKeyName: "plan_person_choices_option_fkey"
      columns: ["household_id","option_id"]
isOneToOne: false
      referencedRelation: "diet_options"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"progress_photos": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"measurement_id": string | null,"pose": string,"storage_path": string,"taken_on": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"measurement_id"?: string | null,"pose": string,"storage_path": string,"taken_on": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"measurement_id"?: string | null,"pose"?: string,"storage_path"?: string,"taken_on"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "progress_photos_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "progress_photos_household_id_measurement_id_fkey"
      columns: ["household_id","measurement_id"]
isOneToOne: false
      referencedRelation: "body_measurements"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "progress_photos_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"progress_reviews": {
                  Row: {
                    "created_at": string,"digestion": number | null,"energy": number | null,"household_id": string,"hunger": number | null,"id": string,"note": string | null,"reviewed_on": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"digestion"?: number | null,"energy"?: number | null,"household_id": string,"hunger"?: number | null,"id"?: string,"note"?: string | null,"reviewed_on": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"digestion"?: number | null,"energy"?: number | null,"household_id"?: string,"hunger"?: number | null,"id"?: string,"note"?: string | null,"reviewed_on"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "progress_reviews_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "progress_reviews_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"progress_review_pending": {
                  Row: {
                    "household_id": string,"proposed_on": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"proposed_on"?: string,"user_id": string
                  }
                  Update: {
                    "household_id"?: string,"proposed_on"?: string,"user_id"?: string
                  }
                  Relationships: []
                },"push_subscriptions": {
                  Row: {
                    "auth": string | null,"channel": string,"created_at": string,"endpoint": string,"household_id": string,"id": string,"last_sent_at": string | null,"native_ui": boolean,"p256dh": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth"?: string | null,"channel"?: string,"created_at"?: string,"endpoint": string,"household_id": string,"id"?: string,"last_sent_at"?: string | null,"native_ui"?: boolean,"p256dh"?: string | null,"user_id": string
                  }
                  Update: {
                    "auth"?: string | null,"channel"?: string,"created_at"?: string,"endpoint"?: string,"household_id"?: string,"id"?: string,"last_sent_at"?: string | null,"native_ui"?: boolean,"p256dh"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_subscriptions_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"receipt_aliases": {
                  Row: {
                    "alias": string,"food_id": string | null,"household_id": string,"id": string,"ignored": boolean,"unit_grams": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alias": string,"food_id"?: string | null,"household_id": string,"id"?: string,"ignored"?: boolean,"unit_grams"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "alias"?: string,"food_id"?: string | null,"household_id"?: string,"id"?: string,"ignored"?: boolean,"unit_grams"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipt_aliases_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "receipt_aliases_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"receipts": {
                  Row: {
                    "code": string,"created_at": string,"household_id": string,"id": string,"purchased_on": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"household_id": string,"id"?: string,"purchased_on": string,"user_id"?: string | null
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"household_id"?: string,"id"?: string,"purchased_on"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"reader_links": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"expires_at": string,"household_id": string,"id": string,"reader_email": string | null,"reader_name": string | null,"reader_user_id": string | null,"revoked_at": string | null,"token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"expires_at"?: string,"household_id": string,"id"?: string,"reader_email"?: string | null,"reader_name"?: string | null,"reader_user_id"?: string | null,"revoked_at"?: string | null,"token"?: string,"user_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"reader_email"?: string | null,"reader_name"?: string | null,"reader_user_id"?: string | null,"revoked_at"?: string | null,"token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reader_links_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reader_links_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                },"shake_doses": {
                  Row: {
                    "dose_date": string,"food_id": string,"grams": number,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"only_shake": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "dose_date": string,"food_id": string,"grams": number,"household_id": string,"meal": Database["public"]['Enums']["meal_type"],"only_shake"?: boolean,"user_id": string
                  }
                  Update: {
                    "dose_date"?: string,"food_id"?: string,"grams"?: number,"household_id"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"only_shake"?: boolean,"user_id"?: string
                  }
                  Relationships: []
                },"shake_marks": {
                  Row: {
                    "created_at": string,"food_id": string,"grams": number,"household_id": string,"mark_date": string,"meal": Database["public"]['Enums']["meal_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"food_id": string,"grams": number,"household_id": string,"mark_date": string,"meal": Database["public"]['Enums']["meal_type"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"food_id"?: string,"grams"?: number,"household_id"?: string,"mark_date"?: string,"meal"?: Database["public"]['Enums']["meal_type"],"user_id"?: string
                  }
                  Relationships: []
                },"shopping_extras": {
                  Row: {
                    "created_at": string,"food_id": string,"grams": number | null,"household_id": string,"id": string,"list_week": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"food_id": string,"grams"?: number | null,"household_id": string,"id"?: string,"list_week": string
                  }
                  Update: {
                    "created_at"?: string,"food_id"?: string,"grams"?: number | null,"household_id"?: string,"id"?: string,"list_week"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_extras_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"shopping_skips": {
                  Row: {
                    "created_at": string,"created_by": string | null,"food_id": string,"household_id": string,"list_week": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"food_id": string,"household_id": string,"list_week": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"food_id"?: string,"household_id"?: string,"list_week"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shopping_skips_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"stock_items": {
                  Row: {
                    "created_at": string,"dish_id": string | null,"food_id": string | null,"household_id": string,"id": string,"list_week": string | null,"location": Database["public"]['Enums']["storage_location"],"opened_on": string | null,"pack_cut": string | null,"pack_leftover": boolean,"pack_meal": Database["public"]['Enums']["meal_type"] | null,"pack_meal_date": string | null,"pack_no": number | null,"refrozen": boolean,"scrap_kept": number | null,"thawed_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dish_id"?: string | null,"food_id"?: string | null,"household_id": string,"id"?: string,"list_week"?: string | null,"location": Database["public"]['Enums']["storage_location"],"opened_on"?: string | null,"pack_cut"?: string | null,"pack_leftover"?: boolean,"pack_meal"?: Database["public"]['Enums']["meal_type"] | null,"pack_meal_date"?: string | null,"pack_no"?: number | null,"refrozen"?: boolean,"scrap_kept"?: number | null,"thawed_on"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"dish_id"?: string | null,"food_id"?: string | null,"household_id"?: string,"id"?: string,"list_week"?: string | null,"location"?: Database["public"]['Enums']["storage_location"],"opened_on"?: string | null,"pack_cut"?: string | null,"pack_leftover"?: boolean,"pack_meal"?: Database["public"]['Enums']["meal_type"] | null,"pack_meal_date"?: string | null,"pack_no"?: number | null,"refrozen"?: boolean,"scrap_kept"?: number | null,"thawed_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_items_dish_fkey"
      columns: ["household_id","dish_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "stock_items_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "stock_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "created_at": string,"delta": number,"extra_meal_id": string | null,"for_user": string | null,"from_location": Database["public"]['Enums']["storage_location"] | null,"household_id": string,"id": string,"item_id": string,"kind": Database["public"]['Enums']["stock_movement_kind"],"meal": Database["public"]['Enums']["meal_type"] | null,"plan_date": string | null,"to_location": Database["public"]['Enums']["storage_location"] | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"delta": number,"extra_meal_id"?: string | null,"for_user"?: string | null,"from_location"?: Database["public"]['Enums']["storage_location"] | null,"household_id": string,"id"?: string,"item_id": string,"kind": Database["public"]['Enums']["stock_movement_kind"],"meal"?: Database["public"]['Enums']["meal_type"] | null,"plan_date"?: string | null,"to_location"?: Database["public"]['Enums']["storage_location"] | null,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"delta"?: number,"extra_meal_id"?: string | null,"for_user"?: string | null,"from_location"?: Database["public"]['Enums']["storage_location"] | null,"household_id"?: string,"id"?: string,"item_id"?: string,"kind"?: Database["public"]['Enums']["stock_movement_kind"],"meal"?: Database["public"]['Enums']["meal_type"] | null,"plan_date"?: string | null,"to_location"?: Database["public"]['Enums']["storage_location"] | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_confirmation_fkey"
      columns: ["household_id","plan_date","meal"]
isOneToOne: false
      referencedRelation: "meal_confirmations"
      referencedColumns: ["household_id","plan_date","meal"]
    },{
      foreignKeyName: "stock_movements_extra_fkey"
      columns: ["household_id","extra_meal_id"]
isOneToOne: false
      referencedRelation: "extra_meals"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "stock_movements_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_item_fkey"
      columns: ["household_id","item_id"]
isOneToOne: false
      referencedRelation: "stock_items"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "stock_movements_item_fkey"
      columns: ["household_id","item_id"]
isOneToOne: false
      referencedRelation: "stock_levels"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"target_periods": {
                  Row: {
                    "created_at": string,"ends_on": string | null,"fat_g_per_kg": number | null,"goal_adjustment_pct": number,"household_id": string,"id": string,"name": string,"protein_g_per_kg": number | null,"starts_on": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_on"?: string | null,"fat_g_per_kg"?: number | null,"goal_adjustment_pct": number,"household_id": string,"id"?: string,"name": string,"protein_g_per_kg"?: number | null,"starts_on": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"ends_on"?: string | null,"fat_g_per_kg"?: number | null,"goal_adjustment_pct"?: number,"household_id"?: string,"id"?: string,"name"?: string,"protein_g_per_kg"?: number | null,"starts_on"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "target_periods_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "target_periods_household_id_user_id_fkey"
      columns: ["household_id","user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    }
                  ]
                }
          }
          Views: {
            "stock_levels": {
                  Row: {
                    "created_at": string,"dish_id": string | null,"food_id": string | null,"household_id": string,"id": string,"list_week": string | null,"location": Database["public"]['Enums']["storage_location"],"opened_on": string | null,"pack_cut": string | null,"pack_leftover": boolean | null,"pack_meal": Database["public"]['Enums']["meal_type"] | null,"pack_meal_date": string | null,"pack_no": number | null,"quantity": number | null,"refrozen": boolean | null,"thawed_on": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "stock_items_dish_fkey"
      columns: ["household_id","dish_id"]
isOneToOne: false
      referencedRelation: "dishes"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "stock_items_food_fkey"
      columns: ["household_id","food_id"]
isOneToOne: false
      referencedRelation: "foods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "stock_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "lightened_meals":
{ Args: { "from_date": string,"hid": string,"to_date": string }; Returns: {
          "dropped": boolean,"light": Json,"lines": Json,"meal": string,"option_id": string,"plan_date": string,"user_id": string
        }[]
                           },
"add_household_item":
{ Args: { "hid": string,"product": string }; Returns: string
                           },
"create_household_item":
{ Args: { "hid": string,"item_name"?: string,"product"?: string,"qty"?: number,"store"?: string,"unit"?: string }; Returns: string
                           },
"add_own_option":
{ Args: { "all_days": boolean,"description": string,"hid": string,"items": Json,"name": string,"slot": string }; Returns: string
                           },
"add_stock":
{ Args: { "entry": Json,"hid": string }; Returns: string
                           },
"claim_due_notifications":
{ Args: { "at_time"?: string }; Returns: Json
                           },
"claim_gemini_call":
{ Args: { "p_chunk": string,"p_household_daily": number,"p_household_model_daily": number,"p_job_max": number,"p_model": string,"p_rpd": number,"p_rpm": number }; Returns: Json
                           },
"claim_meal_estimate":
{ Args: { "p_daily": number,"p_household": string,"p_model": string }; Returns: Json
                           },
"set_stock_opened_on":
{ Args: { "hid": string,"item": string,"on_date": string }; Returns: undefined
                           },
"keep_stock_scraps":
{ Args: { "hid": string,"items": string[] }; Returns: undefined
                           },
"stock_scraps":
{ Args: { "hid": string }; Returns: {
                              "food_id": string,"item_id": string,"location": Database["public"]['Enums']["storage_location"],"quantity": number,"since": string,"taken": number
                            }[]
                           },
"clear_stock_thawed":
{ Args: { "hid": string,"item": string }; Returns: undefined
                           },
"close_stock":
{ Args: { "hid": string,"item": string }; Returns: undefined
                           },
"confirm_extra_meal":
{ Args: { "extra_id": string,"hid": string,"person"?: string }; Returns: Json
                           },
"confirm_meal":
{ Args: { "cooked"?: Json,"finished"?: Json,"hid": string,"lines"?: Json,"on_date": string,"people": Json,"which_meal": Database["public"]['Enums']["meal_type"] }; Returns: Json
                           },
"copy_diet_days":
{ Args: { "copies": Json,"diet": string,"hid": string }; Returns: number
                           },
"create_cooking_batch":
{ Args: { "cook_on": string,"dish": string,"hid": string,"meals": Json }; Returns: string
                           },
"accept_reader_invite":
{ Args: { "invite_token": string,"name": string }; Returns: undefined
                           },
"cancel_reader_invite":
{ Args: never; Returns: undefined
                           },
"create_reader_invite":
{ Args: never; Returns: string
                           },
"my_reader_access":
{ Args: never; Returns: {
          "active": boolean,"link_id": string,"person_name": string
        }[]
                           },
"reader_invite_status":
{ Args: { "invite_token": string }; Returns: Json
                           },
"restore_reader":
{ Args: { "link_id": string }; Returns: undefined
                           },
"revoke_reader":
{ Args: { "link_id": string }; Returns: undefined
                           },
"create_household":
{ Args: { "household_name": string,"member_name": string }; Returns: string
                           },
"create_own_option":
{ Args: { "all_days"?: boolean,"description": string,"for_meal": Database["public"]['Enums']["meal_type"],"hid": string,"items": Json,"name": string,"slot"?: string }; Returns: Json
                           },
"delete_extra_meal":
{ Args: { "extra_id": string,"hid": string }; Returns: undefined
                           },
"delete_own_option":
{ Args: { "hid": string,"own_id": string }; Returns: undefined
                           },
"finish_meal_estimate":
{ Args: { "p_call": number,"p_outcome": string }; Returns: undefined
                           },
"get_invite_code":
{ Args: { "hid": string }; Returns: string
                           },
"import_diet":
{ Args: { "hid": string,"payload": Json }; Returns: string
                           },
"import_health_measurements":
{ Args: { "hid": string,"rows": Json }; Returns: number
                           },
"import_receipt":
{ Args: { "hid": string,"receipt": Json }; Returns: string
                           },
"join_household":
{ Args: { "code": string,"member_name": string }; Returns: string
                           },
"load_generic_foods":
{ Args: { "hid": string }; Returns: number
                           },
"load_history_catalog":
{ Args: { "hid": string }; Returns: number
                           },
"load_starter_catalog":
{ Args: { "hid": string }; Returns: number
                           },
"missing_shopping":
{ Args: { "hid": string,"on_date": string,"person"?: string | null }; Returns: Json
                           },
"move_stock":
{ Args: { "hid": string,"item": string,"to_location": Database["public"]['Enums']["storage_location"] }; Returns: undefined
                           },
"move_stock_refrozen":
{ Args: { "hid": string,"item": string,"mark": boolean,"quantity"?: number,"to_location": Database["public"]['Enums']["storage_location"] }; Returns: string
                           },
"move_stock_part":
{ Args: { "hid": string,"item": string,"quantity": number,"to_location": Database["public"]['Enums']["storage_location"] }; Returns: string
                           },
"open_stock":
{ Args: { "hid": string,"item": string }; Returns: string
                           },
"record_notification_result":
{ Args: { "failed": number,"gone": (string)[],"log_id": number,"sent": number }; Returns: undefined
                           },
"repack_purchase":
{ Args: { "entry": Json,"hid": string,"item": string }; Returns: undefined
                           },
"replace_diet_food":
{ Args: { "from_food": string,"hid": string,"to_food": string }; Returns: number
                           },
"replace_meal_confirmation":
{ Args: { "cooked"?: Json,"finished"?: Json,"hid": string,"lines"?: Json,"on_date": string,"people": Json,"which_meal": Database["public"]['Enums']["meal_type"] }; Returns: Json
                           },
"resolve_meals":
{ Args: { "hid": string,"meals": Json }; Returns: Json
                           },
"save_dish":
{ Args: { "dish": Json,"hid": string,"ingredients": Json }; Returns: string
                           },
"save_extra_meal":
{ Args: { "at_time": string,"extra_id": string,"extra_name": string,"hid": string,"is_away": boolean,"on_date": string,"people": Json }; Returns: string
                           },
"save_food":
{ Args: { "food": Json,"hid": string,"units": Json }; Returns: string
                           },
"join_food_group":
{ Args: { "food": string,"hid": string,"other": string }; Returns: undefined
                           },
"leave_food_group":
{ Args: { "food": string,"hid": string }; Returns: undefined
                           },
"set_food_swap":
{ Args: { "accept": boolean,"food": string,"grams": number,"hid": string,"use_food": string }; Returns: undefined
                           },
"save_day_cutoff":
{ Args: { "hid": string,"starts": string,"uid": string }; Returns: undefined
                           },
"save_meal_times":
{ Args: { "hid": string,"times": Json,"uid": string }; Returns: undefined
                           },
"save_notification_settings":
{ Args: { "hid": string,"settings": Json }; Returns: undefined
                           },
"save_plan":
{ Args: { "choices": Json,"dropped_batch_meals"?: Json,"hid": string }; Returns: undefined
                           },
"save_push_subscription":
{ Args: { "hid": string,"sub": Json }; Returns: string
                           },
"search_mercadona_products":
{ Args: { "lim"?: number,"q": string,"scope"?: string }; Returns: {
              "approx_size": boolean,
"category_id": number | null,
"display_name": string,
"drained_weight": number | null,
"ean": string | null,
"id": string,
"is_pack": boolean,
"pack_size": number | null,
"packaging": string | null,
"published": boolean,
"search_name": string,
"seen_at": string,
"size_format": string | null,
"thumbnail_url": string | null,
"total_units": number | null,
"unit_name": string | null,
"unit_size": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "mercadona_products"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_diet_choices":
{ Args: { "diet": string,"drink"?: Json,"hid": string,"items": Json,"options": Json }; Returns: undefined
                           },
"set_diet_week":
{ Args: { "diet": string,"from_monday": string,"hid": string,"week": number }; Returns: undefined
                           },
"set_food_presence":
{ Args: { "food": string,"hid": string,"present": boolean,"since"?: string,"week"?: string }; Returns: undefined
                           },
"set_household_quantity":
{ Args: { "food": string,"hid": string,"qty"?: number }; Returns: undefined
                           },
"set_food_store":
{ Args: { "fid": string,"hid": string,"new_store": Database["public"]['Enums']["store_kind"] }; Returns: undefined
                           },
"bring_meal":
{ Args: { "for_person"?: string,"hid": string,"leaves_batch"?: boolean,"picked": string,"source_date": string,"to_date": string,"which_meal": Database["public"]['Enums']["meal_type"] }; Returns: undefined
                           },
"set_person_choices":
{ Args: { "choices": Json,"hid": string }; Returns: undefined
                           },
"set_plan_away":
{ Args: { "away": boolean,"hid": string,"on_date": string,"person": string,"which_meal": Database["public"]['Enums']["meal_type"] }; Returns: undefined
                           },
"set_progress_sharing":
{ Args: { "hid": string,"shares": boolean }; Returns: boolean
                           },
"set_shopping_margin":
{ Args: { "hid": string,"pct": number }; Returns: number
                           },
"remove_stock":
{ Args: { "hid": string,"parts": Json,"reason": Database["public"]['Enums']["stock_movement_kind"] }; Returns: string[]
                           },
"undo_remove_stock":
{ Args: { "hid": string,"movements": string[] }; Returns: undefined
                           },
"set_stock_quantity":
{ Args: { "hid": string,"item": string,"quantity": number,"reason": Database["public"]['Enums']["stock_movement_kind"] }; Returns: undefined
                           },
"suggest_mercadona_products":
{ Args: { "queries": (string)[],"scope"?: string }; Returns: {
              "product_id": string,"query": string,"rank": number
            }[]
                           },
"sync_daily_activity":
{ Args: { "days": Json,"hid": string }; Returns: number
                           },
"sync_meal_defaults":
{ Args: { "defaults": Json,"from_date": string,"hid": string,"to_date": string }; Returns: undefined
                           },
"sync_shake_doses":
{ Args: { "doses": Json,"from_date": string,"hid": string,"to_date": string }; Returns: undefined
                           },"sync_meal_needs":
{ Args: { "from_date": string,"hid": string,"needs": Json,"to_date": string }; Returns: undefined
                           },
"undo_extra_meal":
{ Args: { "extra_id": string,"hid": string,"person": string }; Returns: undefined
                           },
"undo_meal_confirmation":
{ Args: { "hid": string,"on_date": string,"person": string,"which_meal": Database["public"]['Enums']["meal_type"] }; Returns: undefined
                           },
"undo_purchase":
{ Args: { "hid": string,"item": string }; Returns: undefined
                           },
"update_own_option":
{ Args: { "description": string,"hid": string,"items": Json,"name": string,"own_id": string }; Returns: undefined
                           },
"use_food_stock":
{ Args: { "food": string,"grams": number,"hid": string }; Returns: number
                           },
"use_stock_item":
{ Args: { "grams": number,"hid": string,"item": string }; Returns: number
                           }
          }
          Enums: {
            "activity_level": "sedentary"|"semisedentary"|"light"|"moderate"|"high","away_size": "light"|"normal"|"heavy","body_goal": "lose_fat"|"maintain"|"gain_muscle","day_kind": "workday"|"weekend","food_category": "protein"|"carb"|"other","food_keeping": "freezes"|"keeps"|"weekly","food_stock_mode": "weighed"|"by_pack"|"presence","household_role": "admin"|"viewer","ingredient_role": "main_protein"|"main_carb"|"peripheral"|"staple","main_kind": "lean"|"fatty"|"canned"|"egg"|"egg_white"|"cold_cut"|"dairy"|"fatty_cheese"|"bone_in"|"dry_carb"|"tuber"|"bread","meal_addition_kind": "shake"|"protein","meal_status": "eaten"|"adjusted"|"away"|"skipped"|"unrecorded"|"other"|"free","meal_type": "breakfast"|"mid_morning"|"lunch"|"snack"|"dinner","measurement_source": "tanita"|"renpho"|"manual"|"health_connect","notification_kind": "thaw"|"cooking"|"missing"|"missing_today"|"missing_meal"|"auto_confirmed"|"shake"|"shake_late"|"weigh"|"thaw_out"|"progress_review","quantity_basis": "serving"|"batch","sex": "female"|"male","stock_movement_kind": "purchase"|"entry"|"cooked"|"consume"|"discard"|"adjust"|"move"|"open","storage_location": "pantry"|"fridge"|"freezer","store_kind": "greengrocer"|"butcher"|"mercadona"|"other"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "activity_level": ["sedentary", "semisedentary", "light", "moderate", "high"],"away_size": ["light", "normal", "heavy"],"body_goal": ["lose_fat", "maintain", "gain_muscle"],"day_kind": ["workday", "weekend"],"food_category": ["protein", "carb", "other"],"food_keeping": ["freezes", "keeps", "weekly"],"food_stock_mode": ["weighed", "by_pack", "presence"],"household_role": ["admin", "viewer"],"ingredient_role": ["main_protein", "main_carb", "peripheral", "staple"],"main_kind": ["lean", "fatty", "canned", "egg", "egg_white", "cold_cut", "dairy", "fatty_cheese", "bone_in", "dry_carb", "tuber", "bread"],"meal_addition_kind": ["shake", "protein"],"meal_status": ["eaten", "adjusted", "away", "skipped", "unrecorded", "other", "free"],"meal_type": ["breakfast", "mid_morning", "lunch", "snack", "dinner"],"measurement_source": ["tanita", "renpho", "manual", "health_connect"],"notification_kind": ["thaw", "cooking", "missing", "missing_today", "missing_meal", "auto_confirmed", "shake", "shake_late", "weigh", "thaw_out", "progress_review"],"quantity_basis": ["serving", "batch"],"sex": ["female", "male"],"stock_movement_kind": ["purchase", "entry", "cooked", "consume", "discard", "adjust", "move", "open"],"storage_location": ["pantry", "fridge", "freezer"],"store_kind": ["greengrocer", "butcher", "mercadona", "other"]
          }
        }
} as const
