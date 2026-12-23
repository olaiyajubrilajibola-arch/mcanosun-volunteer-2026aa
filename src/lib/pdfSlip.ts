import { jsPDF } from 'jspdf';
import type { CandidateMeResponse } from '../types/api.ts';
import { QURAN_VERSES, STATUS_LABELS, THANK_YOU_BLESSING } from '../shared/constants.ts';

/**
 * Generates and downloads a formal A4 MCAN Osun Volunteer Registration Slip PDF.
 */
export function downloadRegistrationSlipPdf(data: CandidateMeResponse): void {
  const { applicant, assessment } = data;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Deep forest green header band
  doc.setFillColor(13, 110, 63);
  doc.rect(0, 0, pageWidth, 38, 'F');

  // Subtle regal gold bottom trim line
  doc.setFillColor(184, 134, 11);
  doc.rect(0, 38, pageWidth, 2, 'F');

  // Logo space box (left)
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, 9, 20, 20, 2, 2, 'S');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('MCAN', margin + 10, 18, { align: 'center' });
  doc.setFontSize(6.5);
  doc.text('OSUN', margin + 10, 22, { align: 'center' });

  // Title text
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text("Muslim Corpers' Association of Nigeria", margin + 26, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('Osun State Chapter — Volunteer Registration & Assessment Slip', margin + 26, 24);
  doc.setFontSize(8.5);
  doc.setTextColor(230, 245, 236);
  doc.text('Official Service Year 2026 Volunteer Record', margin + 26, 30);

  let y = 50;

  // Volunteer Number Highlight Strip
  doc.setFillColor(238, 245, 240);
  doc.setDrawColor(215, 224, 217);
  doc.roundedRect(margin, y, contentWidth, 20, 2, 2, 'FD');

  doc.setTextColor(67, 87, 76);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('PERMANENT VOLUNTEER NUMBER', margin + 5, y + 7);

  doc.setTextColor(12, 34, 23);
  doc.setFont('courier', 'bold');
  doc.setFontSize(15);
  doc.text(applicant.volunteerNumber, margin + 5, y + 15);

  doc.setTextColor(67, 87, 76);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('APPLICATION STATUS', pageWidth - margin - 5, y + 7, { align: 'right' });

  doc.setTextColor(13, 110, 63);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(STATUS_LABELS[applicant.status] ?? applicant.status, pageWidth - margin - 5, y + 14.5, {
    align: 'right',
  });

  y += 30;

  // Helper for section heading
  const drawSectionHeading = (title: string) => {
    doc.setTextColor(12, 34, 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(title, margin, y);
    doc.setDrawColor(184, 134, 11);
    doc.setLineWidth(0.4);
    doc.line(margin, y + 2, margin + 38, y + 2);
    doc.setDrawColor(215, 224, 217);
    doc.setLineWidth(0.2);
    doc.line(margin + 38, y + 2, pageWidth - margin, y + 2);
    y += 9;
  };

  const drawRow = (label: string, value: string, xOffset = 0, colWidth = contentWidth) => {
    doc.setTextColor(92, 108, 99);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(label, margin + xOffset, y);
    doc.setTextColor(12, 34, 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const wrapped = doc.splitTextToSize(value || '—', colWidth - 4);
    doc.text(wrapped, margin + xOffset, y + 4.5);
    return wrapped.length * 4.2 + 6;
  };

  drawSectionHeading('Applicant Information');

  const h1 = Math.max(
    drawRow('Full Name', applicant.fullName, 0, contentWidth * 0.5),
    drawRow('Gender', applicant.gender === 'male' ? 'Brother (Male)' : 'Sister (Female)', contentWidth * 0.52, contentWidth * 0.48),
  );
  y += h1;

  const h2 = Math.max(
    drawRow('WhatsApp Number', applicant.whatsapp, 0, contentWidth * 0.5),
    drawRow('NYSC State Code', applicant.nyscCode, contentWidth * 0.52, contentWidth * 0.48),
  );
  y += h2;

  const h3 = Math.max(
    drawRow('LGA of Primary Assignment', `${applicant.lga} (Zone ${applicant.zoneCode})`, 0, contentWidth * 0.5),
    drawRow('Weekly Availability', applicant.weeklyAvailability, contentWidth * 0.52, contentWidth * 0.48),
  );
  y += h3;

  const h4 = Math.max(
    drawRow('Institution', applicant.institution, 0, contentWidth * 0.5),
    drawRow('Course of Study', applicant.courseOfStudy, contentWidth * 0.52, contentWidth * 0.48),
  );
  y += h4 + 3;

  drawSectionHeading('Selected Volunteer Posts');

  const firstChoiceDetail = applicant.firstChoicePost
    ? [
        applicant.firstChoicePost.name,
        `(${applicant.firstChoicePost.departmentName})`,
        applicant.firstChoicePost.zone ? `— Zone ${applicant.firstChoicePost.zone}` : '',
        applicant.firstChoicePost.lga ? `— ${applicant.firstChoicePost.lga}` : '',
      ]
        .filter(Boolean)
        .join(' ')
    : '—';

  y += drawRow('First Choice (Assessment Post)', firstChoiceDetail, 0, contentWidth);

  if (applicant.secondChoicePost) {
    const secondDetail = [
      applicant.secondChoicePost.name,
      `(${applicant.secondChoicePost.departmentName})`,
      applicant.secondChoicePost.zone ? `— Zone ${applicant.secondChoicePost.zone}` : '',
      applicant.secondChoicePost.lga ? `— ${applicant.secondChoicePost.lga}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    y += drawRow('Second Choice (Optional)', secondDetail, 0, contentWidth);
  }
  y += 3;

  // Assessment Summary
  drawSectionHeading('Assessment Summary');
  const scores = assessment?.scores;

  if (scores) {
    const boxW = (contentWidth - 9) / 4;
    const scoreItems = [
      { label: 'Deen', val: `${scores.deenScore} / 25` },
      { label: 'Work Ethics', val: `${scores.ethicsScore} / 20` },
      { label: 'Role Knowledge', val: `${scores.roleScore} / 25` },
      {
        label: scores.writtenScore !== null ? 'Written (Graded)' : 'Written Answer',
        val: scores.writtenScore !== null ? `${scores.writtenScore} / 30` : 'Pending review',
      },
    ];

    scoreItems.forEach((item, idx) => {
      const bx = margin + idx * (boxW + 3);
      doc.setFillColor(250, 251, 249);
      doc.setDrawColor(215, 224, 217);
      doc.roundedRect(bx, y, boxW, 18, 1.5, 1.5, 'FD');
      doc.setTextColor(67, 87, 76);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(item.label, bx + 4, y + 6.5);
      doc.setTextColor(12, 34, 23);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(item.val, bx + 4, y + 13.5);
    });
    y += 24;

    doc.setFillColor(12, 34, 23);
    doc.roundedRect(margin, y, contentWidth, 14, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const totalLabel =
      scores.totalScore !== null
        ? 'Final Combined Score (Objective + Written Rubric)'
        : 'Immediate Objective Score (Written Answer Pending Review)';
    doc.text(totalLabel, margin + 5, y + 8.8);
    doc.setFont('courier', 'bold');
    doc.setFontSize(12);
    const totalText =
      scores.totalScore !== null
        ? `${scores.totalScore} / 100`
        : `${scores.objectiveTotal} / 70`;
    doc.text(totalText, pageWidth - margin - 5, y + 9, { align: 'right' });
    y += 20;

    doc.setTextColor(80, 96, 88);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(
      'Note: Assessment scores guide committee selection and do not guarantee appointment.',
      margin,
      y,
    );
    y += 9;
  } else {
    doc.setTextColor(80, 96, 88);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text('Assessment not yet submitted. Resume using your Volunteer Number and WhatsApp number.', margin, y + 2);
    y += 12;
  }

  // Blessing & Qur'an Verses
  doc.setFillColor(251, 246, 232);
  doc.setDrawColor(218, 198, 138);
  doc.roundedRect(margin, y, contentWidth, 42, 2, 2, 'FD');

  doc.setTextColor(12, 34, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const blessLines = doc.splitTextToSize(THANK_YOU_BLESSING, contentWidth - 12);
  doc.text(blessLines, pageWidth / 2, y + 8, { align: 'center' });

  let vy = y + 17;
  doc.setFont('times', 'italic');
  doc.setFontSize(8.8);
  doc.setTextColor(40, 56, 47);
  for (const v of QURAN_VERSES) {
    const line = `"${v.text}" (${v.reference})`;
    const wrapped = doc.splitTextToSize(line, contentWidth - 12);
    doc.text(wrapped, pageWidth / 2, vy, { align: 'center' });
    vy += wrapped.length * 4 + 2.5;
  }

  // Footer
  const footerY = doc.internal.pageSize.getHeight() - 14;
  doc.setDrawColor(215, 224, 217);
  doc.line(margin, footerY - 5, pageWidth - margin, footerY - 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 115, 107);
  doc.text(
    `Generated ${new Date().toLocaleString('en-NG')} · Keep this slip confidential under the Nigeria Data Protection Act.`,
    margin,
    footerY,
  );
  doc.text('MCAN Osun State Chapter', pageWidth - margin, footerY, { align: 'right' });

  doc.save(`${applicant.volunteerNumber}-Slip.pdf`);
}
