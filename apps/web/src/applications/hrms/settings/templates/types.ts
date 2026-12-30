export type TemplateCategory = 'forms' | 'emails' | 'letters';

export type TemplateBlockType =
  | 'header'
  | 'heading'
  | 'text'
  | 'info_card'
  | 'button'
  | 'image'
  | 'logo'
  | 'icon'
  | 'banner'
  | 'alert'
  | 'social'
  | 'contact'
  | 'table'
  | 'divider'
  | 'spacer'
  | 'columns'
  | 'container'
  | 'footer'
  | 'document_settings';

export type EmailSafeFontKey = 'sans' | 'serif' | 'mono' | 'georgia' | 'trebuchet' | 'verdana';

export interface InfoCardRow {
  id: string;
  label: string;
  value: string;
}

export interface SocialLinkItem {
  id: string;
  platform: 'linkedin' | 'website' | 'email' | 'twitter' | 'instagram';
  label: string;
  url: string;
}

export interface EmailTableData {
  headers: string[];
  rows: string[][];
  striped?: boolean;
  headerBgColor?: string;
}

export interface BlockSpacing {
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  marginTop?: number;
  marginBottom?: number;
  linkedPadding?: boolean;
}

export interface BlockBorder {
  width?: number;
  style?: 'none' | 'solid' | 'dashed' | 'dotted';
  color?: string;
  radius?: number;
}

export interface BlockTypography {
  fontFamily?: EmailSafeFontKey;
  fontSize?: number;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  lineHeight?: number;
  letterSpacing?: number;
  color?: string;
  backgroundColor?: string;
}

export interface EmailDesignSettings {
  emailBackground: string;
  contentBackground: string;
  contentWidth: number;
  defaultFont: EmailSafeFontKey;
  defaultTextColor: string;
  defaultHeadingColor: string;
  defaultLinkColor: string;
  primaryColor: string;
  secondaryColor: string;
  defaultSectionSpacing: number;
  defaultButtonVariant: 'primary' | 'outline';
  defaultButtonRadius: 'none' | 'sm' | 'md' | 'lg';
}

export interface UploadedStudioAsset {
  id: string;
  name: string;
  dataUrl: string;
  uploadedAt: string;
  sizeBytes?: number;
}

export interface SavedReusableBlock {
  id: string;
  name: string;
  category: 'header' | 'content' | 'footer' | 'cta' | 'custom';
  block: TemplateBlock;
  createdAt: string;
}

export interface TemplateBlock {
  id: string;
  type: TemplateBlockType;
  layerName?: string;
  locked?: boolean;
  align?: 'left' | 'center' | 'right';
  padding?: 'compact' | 'normal' | 'spacious';
  spacing?: BlockSpacing;
  border?: BlockBorder;
  typography?: BlockTypography;
  backgroundColor?: string;
  textColor?: string;
  textSize?: 'sm' | 'md' | 'lg';
  fontFamily?: EmailSafeFontKey;
  widthPercent?: number;
  heightPx?: number;
  lockAspectRatio?: boolean;
  // header
  title?: string;
  subtitle?: string;
  showLogo?: boolean;
  headerColor?: string;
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
  buttonColor?: string;
  buttonTextColor?: string;
  buttonSize?: 'sm' | 'md' | 'lg';
  buttonRadius?: 'none' | 'sm' | 'md' | 'lg';
  buttonWidthMode?: 'auto' | 'full';
  buttonBorderColor?: string;
  // image / logo
  imageUrl?: string;
  imageAlt?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageLink?: string;
  imageFit?: 'contain' | 'cover' | 'fill';
  imageCrop?: 'original' | '16:9' | '4:3' | '1:1';
  imageRadius?: number;
  // icon
  iconSymbol?: string;
  iconLabel?: string;
  iconColor?: string;
  iconSize?: number;
  // banner
  bannerBadge?: string;
  bannerTitle?: string;
  bannerSubtitle?: string;
  bannerCtaLabel?: string;
  bannerCtaUrl?: string;
  bannerColor?: string;
  // alert
  alertTone?: 'info' | 'success' | 'warning';
  alertTitle?: string;
  alertContent?: string;
  // social
  socialLinks?: SocialLinkItem[];
  // contact
  contactTitle?: string;
  contactEmail?: string;
  contactPhone?: string;
  contactAddress?: string;
  contactHours?: string;
  // table
  tableData?: EmailTableData;
  // spacer
  spacerHeight?: number;
  // columns (supports 1/2/3 columns, nested child blocks & legacy leftContent/rightContent)
  columnCount?: 1 | 2 | 3;
  columnDistribution?: 'equal' | 'wide-left' | 'wide-right';
  columnsData?: TemplateBlock[][];
  leftContent?: string;
  rightContent?: string;
  // container (nested child blocks)
  children?: TemplateBlock[];
  // persisted document-level design settings (stripped from rendered HTML rows)
  designSettings?: Partial<EmailDesignSettings>;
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
