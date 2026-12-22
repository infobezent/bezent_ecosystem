import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  validatePassportPhotoFile,
  validatePassportPhotoDimensions,
  PASSPORT_PHOTO_MIN_BYTES,
  PASSPORT_PHOTO_MAX_BYTES,
} from '../utils/passportPhotoValidation';
import { PassportPhotoUpload } from '../components/PassportPhotoUpload';
import { OnlineAccessSection } from '../components/OnlineAccessSection';
import { RegistrationConfigProvider } from '../registration/registrationConfig';
import { defaultRegistrationConfiguration } from './registrationConfigFixture';

describe('Passport-Size Photograph validation', () => {
  it('accepts valid JPG, JPEG, and PNG files within 20 KB – 200 KB', () => {
    expect(
      validatePassportPhotoFile({ name: 'photo.jpg', type: 'image/jpeg', size: 50 * 1024 }),
    ).toEqual({ valid: true });
    expect(
      validatePassportPhotoFile({
        name: 'photo.jpeg',
        type: 'image/jpeg',
        size: PASSPORT_PHOTO_MIN_BYTES,
      }),
    ).toEqual({ valid: true });
    expect(
      validatePassportPhotoFile({
        name: 'photo.png',
        type: 'image/png',
        size: PASSPORT_PHOTO_MAX_BYTES,
      }),
    ).toEqual({ valid: true });
  });

  it('rejects unsupported formats', () => {
    const res = validatePassportPhotoFile({
      name: 'avatar.webp',
      type: 'image/webp',
      size: 60 * 1024,
    });
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/JPG, JPEG, or PNG/i);
  });

  it('rejects files smaller than 20 KB or larger than 200 KB', () => {
    const tooSmall = validatePassportPhotoFile({
      name: 'small.jpg',
      type: 'image/jpeg',
      size: 10 * 1024,
    });
    expect(tooSmall.valid).toBe(false);
    expect(tooSmall.error).toMatch(/20 KB/i);

    const tooLarge = validatePassportPhotoFile({
      name: 'large.png',
      type: 'image/png',
      size: 350 * 1024,
    });
    expect(tooLarge.valid).toBe(false);
    expect(tooLarge.error).toMatch(/200 KB/i);
  });

  it('validates image dimensions against minimum resolution', () => {
    expect(validatePassportPhotoDimensions(350, 450)).toEqual({ valid: true });
    const tiny = validatePassportPhotoDimensions(100, 120);
    expect(tiny.valid).toBe(false);
    expect(tiny.error).toMatch(/350 × 450/);
  });
});

describe('PassportPhotoUpload simplified component', () => {
  it('renders compact preview, Choose Photo, and only format/size constraints', () => {
    const html = renderToStaticMarkup(
      <PassportPhotoUpload
        value={{ file: null, fileName: '', previewUrl: '', status: 'Pending' }}
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain('Choose Photo');
    expect(html).toContain('Accepted Formats: JPG, JPEG, PNG');
    expect(html).toContain('File Size: 20 KB – 200 KB');
    expect(html).not.toContain('Photograph Specifications');
    expect(html).not.toContain('Photo Guidelines');
  });

  it('renders Preview, Crop & Reposition, Replace, and Remove when a photo is uploaded', () => {
    const html = renderToStaticMarkup(
      <PassportPhotoUpload
        value={{
          file: null,
          fileName: 'candidate.jpg',
          fileSizeFormatted: '84.0 KB',
          previewUrl: 'data:image/jpeg;base64,/9j/4AAQ',
          width: 350,
          height: 450,
          status: 'Pending',
        }}
        onChange={vi.fn()}
      />,
    );

    expect(html).toContain('Employee passport-size photograph');
    expect(html).toContain('Preview');
    expect(html).toContain('Crop &amp; Reposition');
    expect(html).toContain('Replace');
    expect(html).toContain('Remove');
    expect(html).toContain('candidate.jpg');
  });
});

describe('OnlineAccessSection Company Email', () => {
  it('renders Company Email as mandatory and manually editable (not readOnly or disabled)', () => {
    const html = renderToStaticMarkup(
      <RegistrationConfigProvider configuration={defaultRegistrationConfiguration}>
        <OnlineAccessSection
          value={{
            username: 'arjun.k',
            officialEmail: 'arjun.k@bezent.com',
            mfaRequired: true,
            forcePasswordSetup: true,
            accountActive: true,
          }}
        />
      </RegistrationConfigProvider>,
    );

    expect(html).toContain('id="reg-company-email"');
    expect(html).toContain('value="arjun.k@bezent.com"');
    expect(html).toContain('required=""');
    expect(html).not.toMatch(/id="reg-company-email"[^>]*readonly/i);
    expect(html).not.toMatch(/id="reg-company-email"[^>]*disabled/i);
  });
});
