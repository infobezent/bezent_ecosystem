export type TemplateCategory = 'forms' | 'emails' | 'letters';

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
  mergeTags: string[];
  /** Shows the company's uploaded logo on the letterhead, next to its name. */
  showCompanyLogo: boolean;
}
