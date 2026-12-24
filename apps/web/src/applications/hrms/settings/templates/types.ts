export type TemplateCategory = 'forms' | 'emails' | 'letters';

export type TemplateBlockType =
  | 'header'
  | 'heading'
  | 'text'
  | 'info_card'
  | 'button'
  | 'image'
  | 'divider'
  | 'spacer'
  | 'columns'
  | 'footer';

export interface InfoCardRow {
  id: string;
  label: string;
  value: string;
}

export interface TemplateBlock {
  id: string;
  type: TemplateBlockType;
  align?: 'left' | 'center' | 'right';
  padding?: 'compact' | 'normal' | 'spacious';
  backgroundColor?: string;
  textColor?: string;
  textSize?: 'sm' | 'md' | 'lg';
  // header
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
  // heading
  level?: 'h1' | 'h2' | 'h3';
  // text / heading / footer
  content?: string;
  // info_card
  cardTitle?: string;
  rows?: InfoCardRow[];
  // button
  buttonLabel?: string;
  buttonUrl?: string;
  buttonVariant?: 'primary' | 'outline';
  // image
  imageUrl?: string;
  imageAlt?: string;
  imageWidth?: number;
  // spacer
  spacerHeight?: number;
  // columns
  leftContent?: string;
  rightContent?: string;
}

export interface FormTemplateItem {
  id: string;
  name: string;
  code: string;
  description: string;
  status: 'published' | 'draft';
  fieldsCount: number;
  sectionsCount: number;
  targetAudience: string;
}

export interface EmailTemplateItem {
  id: string;
  name: string;
  code: string;
  category: 'onboarding' | 'lifecycle' | 'offboarding' | 'career';
  subject: string;
  body: string;
  htmlBody?: string;
  blocks?: TemplateBlock[];
  brandColor?: string;
  status: 'published' | 'draft';
  triggerEvent: string;
  mergeTags: string[];
  /** Shows the company's uploaded logo in the email header, next to its name. */
  showCompanyLogo: boolean;
}

export interface LetterFormatItem {
  id: string;
  name: string;
  code: string;
  type:
    | 'offer_letter'
    | 'confirmation_letter'
    | 'promotion_letter'
    | 'transfer_letter'
    | 'experience_letter';
  description: string;
  status: 'published' | 'draft';
  referencePattern: string;
  authorizerRole: string;
  bodyContent: string;
  blocks?: TemplateBlock[];
  brandColor?: string;
  mergeTags: string[];
  /** Shows the company's uploaded logo on the letterhead, next to its name. */
  showCompanyLogo: boolean;
}
