declare module 'bakong-khqr' {
  export interface KhqrStatus {
    code: number;
    errorCode: number | null;
    message: string | null;
  }

  export interface KhqrData {
    qr: string;
    md5: string;
  }

  export interface KhqrResponse<T = KhqrData> {
    status: KhqrStatus;
    data: T | null;
  }

  export interface IndividualInfoOptions {
    accountInformation?: string;
    acquiringBank?: string;
    currency?: number;
    amount?: number;
    billNumber?: string;
    storeLabel?: string;
    terminalLabel?: string;
    mobileNumber?: string;
    purposeOfTransaction?: string;
    languagePreference?: string;
    merchantNameAlternateLanguage?: string;
    merchantCityAlternateLanguage?: string;
    upiMerchantAccount?: string;
    expirationTimestamp?: number;
    merchantCategoryCode?: string;
  }

  export class IndividualInfo {
    constructor(
      bakongAccountID: string,
      merchantName: string,
      merchantCity: string,
      optional?: IndividualInfoOptions,
    );
  }

  export class MerchantInfo {
    constructor(
      bakongAccountID: string,
      merchantName: string,
      merchantCity: string,
      merchantID: string,
      acquiringBank: string,
      optional?: IndividualInfoOptions,
    );
  }

  export class SourceInfo {
    constructor(appIconUrl: string, appName: string, appDeepLinkCallback: string);
  }

  export const khqrData: {
    currency: { usd: number; khr: number };
    merchantType: { merchant: string; individual: string };
  };

  export class BakongKHQR {
    generateIndividual(individualInfo: IndividualInfo): KhqrResponse;
    generateMerchant(merchantInfo: MerchantInfo): KhqrResponse;
    static verify(qrString: string): { isValid: boolean };
    static decode(qrString: string): KhqrResponse<Record<string, unknown>>;
  }
}
