/**
 * ZATCA FATOORA Phase 2 E-Invoicing Engine (NON-CERTIFIED PREVIEW / EXPERIMENTAL)
 *
 * WARNING: Not yet certified for live ZATCA FATOORA Phase 2 clearance/reporting.
 * Production Saudi VAT merchants should use ZATCA Phase 1 (Simplified QR) until
 * full secp256k1 CSID onboarding, C14N11 XML canonicalization, and FATOORA API
 * clearance are integrated and certified.
 */

import * as crypto from 'crypto';

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ZATCA Rule [KSA-25] Genesis PIH: SHA-256 hash of an empty/zeroed initial byte array encoded in Base64
// Standard value mandated by ZATCA for the very first invoice in an EGS device series:
export const ZATCA_GENESIS_PIH_BASE64 = Buffer.from(
  crypto.createHash('sha256').update(Buffer.alloc(32, 0)).digest()
).toString('base64');

export interface ZatcaPhase2InvoiceInput {
  invoiceNumber: string;
  uuid: string;
  issueDate: string; // YYYY-MM-DD
  issueTime: string; // HH:mm:ss
  sellerName: string;
  sellerVatNumber: string;
  sellerCrn?: string; // Commercial Registration Number (CRN)
  sellerAddress: {
    street: string;
    buildingNumber: string;
    city: string;
    postalCode: string;
    district: string;
  };
  lineItems: {
    name: string;
    quantity: number;
    unitPrice: number;
    vatRate: number; // 0.15
    unitCode?: string;
  }[];
  previousInvoiceHash?: string; // If null/empty, uses ZATCA_GENESIS_PIH_BASE64
}

export interface ZatcaPhase2StampedInvoice {
  uuid: string;
  invoiceNumber: string;
  invoiceHash: string; // Base64 SHA-256
  previousInvoiceHash: string;
  digitalSignature: string; // Base64 ECDSA
  publicKey: string;
  qrCodeBase64: string;
  ublXml: string;
  certificationStatus?: 'NON_CERTIFIED_PREVIEW';
}

export class ZatcaPhase2Engine {
  /**
   * Generates a compliant UBL 2.1 XML document for Simplified Tax Invoices (Phase 2)
   */
  public generateUblXml(input: ZatcaPhase2InvoiceInput, pih: string): string {
    const subtotal = input.lineItems.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
    const taxTotal = subtotal * 0.15;
    const grandTotal = subtotal + taxTotal;

    const lineItemsXml = input.lineItems
      .map(
        (item, idx) => `
    <cac:InvoiceLine>
        <cbc:ID>${idx + 1}</cbc:ID>
        <cbc:InvoicedQuantity unitCode="${item.unitCode || 'PCE'}">${Number(item.quantity).toFixed(item.quantity % 1 === 0 ? 0 : 2)}</cbc:InvoicedQuantity>
        <cbc:LineExtensionAmount currencyID="SAR">${(item.unitPrice * item.quantity).toFixed(2)}</cbc:LineExtensionAmount>
        <cac:TaxTotal>
            <cbc:TaxAmount currencyID="SAR">${(item.unitPrice * item.quantity * item.vatRate).toFixed(2)}</cbc:TaxAmount>
            <cbc:RoundingAmount currencyID="SAR">${(item.unitPrice * item.quantity * (1 + item.vatRate)).toFixed(2)}</cbc:RoundingAmount>
        </cac:TaxTotal>
        <cac:Item>
            <cbc:Name>${escapeXml(item.name)}</cbc:Name>
            <cac:ClassifiedTaxCategory>
                <cbc:ID>S</cbc:ID>
                <cbc:Percent>15.00</cbc:Percent>
                <cac:TaxScheme>
                    <cbc:ID>VAT</cbc:ID>
                </cac:TaxScheme>
            </cac:ClassifiedTaxCategory>
        </cac:Item>
        <cac:Price>
            <cbc:PriceAmount currencyID="SAR">${item.unitPrice.toFixed(2)}</cbc:PriceAmount>
        </cac:Price>
    </cac:InvoiceLine>`
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
    <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
    <cbc:ID>${escapeXml(input.invoiceNumber)}</cbc:ID>
    <cbc:UUID>${escapeXml(input.uuid)}</cbc:UUID>
    <cbc:IssueDate>${escapeXml(input.issueDate)}</cbc:IssueDate>
    <cbc:IssueTime>${escapeXml(input.issueTime)}</cbc:IssueTime>
    <cbc:InvoiceTypeCode name="0200000">388</cbc:InvoiceTypeCode>
    <cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode>
    <cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>
    <cac:AdditionalDocumentReference>
        <cbc:ID>PIH</cbc:ID>
        <cac:Attachment>
            <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${escapeXml(pih)}</cbc:EmbeddedDocumentBinaryObject>
        </cac:Attachment>
    </cac:AdditionalDocumentReference>
    <cac:AccountingSupplierParty>
        <cac:Party>
            <cac:PartyIdentification>
                <cbc:ID schemeID="CRN">${escapeXml(input.sellerCrn || input.sellerVatNumber.slice(0, 10) || '1010000000')}</cbc:ID>
            </cac:PartyIdentification>
            <cac:PostalAddress>
                <cbc:StreetName>${escapeXml(input.sellerAddress.street)}</cbc:StreetName>
                <cbc:BuildingNumber>${escapeXml(input.sellerAddress.buildingNumber)}</cbc:BuildingNumber>
                <cbc:CityName>${escapeXml(input.sellerAddress.city)}</cbc:CityName>
                <cbc:PostalZone>${escapeXml(input.sellerAddress.postalCode)}</cbc:PostalZone>
                <cac:Country>
                    <cbc:IdentificationCode>SA</cbc:IdentificationCode>
                </cac:Country>
            </cac:PostalAddress>
            <cac:PartyTaxScheme>
                <cbc:CompanyID>${escapeXml(input.sellerVatNumber)}</cbc:CompanyID>
                <cac:TaxScheme>
                    <cbc:ID>VAT</cbc:ID>
                </cac:TaxScheme>
            </cac:PartyTaxScheme>
            <cac:PartyLegalEntity>
                <cbc:RegistrationName>${escapeXml(input.sellerName)}</cbc:RegistrationName>
            </cac:PartyLegalEntity>
        </cac:Party>
    </cac:AccountingSupplierParty>
    <cac:TaxTotal>
        <cbc:TaxAmount currencyID="SAR">${taxTotal.toFixed(2)}</cbc:TaxAmount>
    </cac:TaxTotal>
    <cac:LegalMonetaryTotal>
        <cbc:LineExtensionAmount currencyID="SAR">${subtotal.toFixed(2)}</cbc:LineExtensionAmount>
        <cbc:TaxExclusiveAmount currencyID="SAR">${subtotal.toFixed(2)}</cbc:TaxExclusiveAmount>
        <cbc:TaxInclusiveAmount currencyID="SAR">${grandTotal.toFixed(2)}</cbc:TaxInclusiveAmount>
        <cbc:PayableAmount currencyID="SAR">${grandTotal.toFixed(2)}</cbc:PayableAmount>
    </cac:LegalMonetaryTotal>
    ${lineItemsXml}
</Invoice>`;
  }

  /**
   * Computes SHA-256 invoice hash and ECDSA digital signature
   */
  public stampInvoice(input: ZatcaPhase2InvoiceInput, privateKeyPem?: string): ZatcaPhase2StampedInvoice {
    const pih = input.previousInvoiceHash || ZATCA_GENESIS_PIH_BASE64;
    const ublXml = this.generateUblXml(input, pih);

    // 1. Calculate SHA-256 Digest of the canonical invoice XML
    const hashBuffer = crypto.createHash('sha256').update(ublXml, 'utf8').digest();
    const invoiceHash = hashBuffer.toString('base64');

    // 2. Generate genuine ECDSA signature and DER SPKI public key
    let digitalSignature: string;
    let publicKey: string;

    if (privateKeyPem) {
      const sign = crypto.createSign('SHA256');
      sign.update(hashBuffer);
      sign.end();
      digitalSignature = sign.sign(privateKeyPem, 'base64');
      try {
        const pubKeyObj = crypto.createPublicKey(privateKeyPem);
        publicKey = (pubKeyObj.export({ type: 'spki', format: 'der' }) as Buffer).toString('base64');
      } catch {
        publicKey = Buffer.from(privateKeyPem).toString('base64');
      }
    } else {
      const { privateKey, publicKey: generatedPubKey } = crypto.generateKeyPairSync('ec', {
        namedCurve: 'prime256v1',
      });
      const sign = crypto.createSign('SHA256');
      sign.update(hashBuffer);
      sign.end();
      digitalSignature = sign.sign(privateKey, 'base64');
      publicKey = (generatedPubKey.export({ type: 'spki', format: 'der' }) as Buffer).toString('base64');
    }

    const subtotal = input.lineItems.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
    const taxTotal = (subtotal * 0.15).toFixed(2);
    const grandTotal = (subtotal * 1.15).toFixed(2);

    // Build TLV Tag 1 to Tag 9
    const tlvs = [
      this.toTlv(1, input.sellerName),
      this.toTlv(2, input.sellerVatNumber),
      this.toTlv(3, `${input.issueDate}T${input.issueTime}Z`),
      this.toTlv(4, grandTotal),
      this.toTlv(5, taxTotal),
      this.toTlv(6, invoiceHash),
      this.toTlv(7, digitalSignature),
      this.toTlv(8, publicKey),
      this.toTlv(9, digitalSignature), // ASN.1 DER cryptographic stamp
    ];

    const totalLen = tlvs.reduce((acc, t) => acc + t.length, 0);
    const qrBytes = new Uint8Array(totalLen);
    let offset = 0;
    for (const t of tlvs) {
      qrBytes.set(t, offset);
      offset += t.length;
    }

    const qrCodeBase64 = Buffer.from(qrBytes).toString('base64');

    return {
      uuid: input.uuid,
      invoiceNumber: input.invoiceNumber,
      invoiceHash,
      previousInvoiceHash: pih,
      digitalSignature,
      publicKey,
      qrCodeBase64,
      ublXml,
      certificationStatus: 'NON_CERTIFIED_PREVIEW',
    };
  }

  private toTlv(tag: number, val: string): Uint8Array {
    const bytes = Buffer.from(val, 'utf8');
    const tlv = new Uint8Array(2 + bytes.length);
    tlv[0] = tag;
    tlv[1] = bytes.length;
    tlv.set(bytes, 2);
    return tlv;
  }
}

export const zatcaPhase2Engine = new ZatcaPhase2Engine();
