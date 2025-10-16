export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendEmailWithTemplateId, sendEmail } from '@/lib/database-email-templates';
import { formatStatusForDisplay } from '@/lib/status-colors';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { level } = await request.json();
    const requestId = parseInt(params.id);

    if (!level || isNaN(requestId)) {
      return NextResponse.json(
        { error: 'Invalid request parameters' },
        { status: 400 }
      );
    }

    // Get request data with user information
    const requestData = await prisma.request.findUnique({
      where: { id: requestId },
      include: {
        user: true
      }
    });

    if (!requestData) {
      return NextResponse.json(
        { error: 'Request not found' },
        { status: 404 }
      );
    }

    // Get approvals for the specified level (only non-approved ones)
    const approvals = await prisma.requestApproval.findMany({
      where: { 
        requestId: requestId,
        level: level,
        // Only include approvals that are not yet approved
        status: {
          in: ['pending_approval', 'for_clarification']
        }
      },
      include: {
        approver: true
      }
    });

    if (approvals.length === 0) {
      return NextResponse.json(
        { error: `No pending approvers found for level ${level}. All approvers may have already acted on this request.` },
        { status: 400 }
      );
    }

    // Get request subject and description from formData
    const formData = requestData.formData as any;
    const requestSubject = formData?.['8'] || formData?.subject || `Request #${requestId}`;
    const requestDescription = formData?.['9'] || formData?.description || 'No description provided';

    // Generate base URL and request URLs
    const baseUrl = process.env.API_BASE_URL || process.env.NEXTAUTH_URL;
    const requestUrl = `${baseUrl}/requests/view/${requestId}`;
    const encodedRequestUrl = encodeURIComponent(requestUrl);

    const requesterName = `${requestData.user.emp_fname} ${requestData.user.emp_lname}`.trim();
    const requesterEmail = requestData.user.emp_email;

    let emailsSent = 0;
    let emailsFailed = 0;
    const failedApprovers: string[] = [];

    // Send email notification to each approver in the level
    for (const approval of approvals) {
      if (!approval.approver?.emp_email) {
        console.log(`Skipping approver ${approval.id} - no email address`);
        emailsFailed++;
        failedApprovers.push(
          `${approval.approver?.emp_fname || ''} ${approval.approver?.emp_lname || ''}`.trim() || 'Unknown'
        );
        continue;
      }

      try {
        const approverName = `${approval.approver.emp_fname} ${approval.approver.emp_lname}`.trim();
        
        // Email variables for approval notification
        const emailVariables = {
          Request_ID: requestId.toString(),
          Request_Status: formatStatusForDisplay(requestData.status || 'for_approval'),
          Request_Subject: requestSubject,
          Request_Description: requestDescription,
          Requester_Name: requesterName,
          Requester_Email: requesterEmail || '',
          Request_Title: requestSubject,
          Approver_Name: approverName,
          Approver_Email: approval.approver.emp_email || '',
          Approval_Comments: '',
          Request_Approval_Status: '',
          Request_Approval_Comment: '',
          Clarification: '',
          Request_URL: requestUrl,
          Request_Link: requestUrl,
          Base_URL: baseUrl || '',
          Encoded_Request_URL: encodedRequestUrl,
        };

        // Determine which email template to use based on approval status
        let templateId: number;
        let emailType: string;
        
        if (approval.status === 'for_clarification') {
          // Use clarification reminder template (template 15)
          templateId = 15;
          emailType = 'clarification reminder';
          console.log(`📧 Sending clarification reminder to ${approverName}`);
        } else {
          // Use regular approval notification template (template 2)
          templateId = 2;
          emailType = 'approval notification';
          console.log(`📧 Sending approval notification to ${approverName}`);
        }

        const emailContent = await sendEmailWithTemplateId(
          templateId,
          emailVariables,
          approval.approver.emp_email
        );

        if (emailContent) {
          await sendEmail({
            to: approval.approver.emp_email,
            subject: emailContent.subject,
            htmlMessage: emailContent.htmlContent,
            message: emailContent.textContent
          });

          console.log(`✅ ${emailType} sent to ${approverName} (${approval.approver.emp_email})`);
          emailsSent++;

          // Update sentOn timestamp for this approval
          await prisma.requestApproval.update({
            where: { id: approval.id },
            data: { 
              sentOn: new Date().toISOString()
            }
          });
        } else {
          console.error(`❌ Failed to generate email content for ${approverName}`);
          emailsFailed++;
          failedApprovers.push(approverName);
        }
      } catch (emailError) {
        console.error(`❌ Error sending email to approver ${approval.id}:`, emailError);
        emailsFailed++;
        failedApprovers.push(
          `${approval.approver?.emp_fname || ''} ${approval.approver?.emp_lname || ''}`.trim() || 'Unknown'
        );
      }
    }

    // Prepare response message
    let message = `Approval notifications sent to ${emailsSent} approver${emailsSent !== 1 ? 's' : ''} in Level ${level}`;
    if (emailsFailed > 0) {
      message += `. Failed to send to ${emailsFailed} approver${emailsFailed !== 1 ? 's' : ''}: ${failedApprovers.join(', ')}`;
    }

    return NextResponse.json({
      success: true,
      message,
      emailsSent,
      emailsFailed,
      failedApprovers
    });

  } catch (error) {
    console.error('Error in send-approval API:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to send approval notifications' },
      { status: 500 }
    );
  }
}
