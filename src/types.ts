export interface User {
  id: string
  full_name: string
  email: string
  role: 'master'
  is_active: boolean
  last_sign_in_at?: string | null
}
export interface Category {
  id: string
  title: string
  slug: string
  sort_order: number
  is_active: boolean
}
export interface Photo {
  id: string
  url: string
  thumb: string
  widths?: number[]
  alt: string
  caption: string
  sort_order: number
  width: number
  height: number
}
export interface Project {
  id: string
  title: string
  slug: string
  description: string
  category_id: string
  status: 'draft' | 'published' | 'archived'
  is_featured: boolean
  sort_order: number
  seo_title: string
  seo_description: string
  images: Photo[]
  cover_image_id: string | null
}
export interface Service {
  id: string
  title: string
  slug: string
  short_description: string
  description: string
  image: Photo | null
  benefits: string[]
  sort_order: number
  is_published: boolean
  seo_title: string
  seo_description: string
  project_ids: string[]
}
export interface Settings {
  brand: string
  logo: string
  city: string
  phone: string
  email: string
  hours: string
  telegram: string
  whatsapp: string
  instagram: string
  cta: string
  hero_title: string
  hero_description: string
  about: string
  portfolio_intro: string
  privacy: string
  seo_title: string
  seo_description: string
  ratings: boolean
  benefits: string[]
  steps: string[]
  sections: string[]
}
export interface Review {
  id: string
  author_name: string
  body: string
  rating: number | null
  status: 'pending' | 'approved' | 'rejected' | 'archived'
  created_at: string
}
export interface Site {
  settings: Settings
  categories: Category[]
  projects: Project[]
  services: Service[]
  reviews: Review[]
}
export interface Lead {
  id: string
  public_number: string
  name: string
  phone: string
  email: string
  message: string
  service_title: string | null
  opened_at: string | null
  created_at: string
}
export interface MailSettings {
  notification_email: string
  email_configured: boolean
}
