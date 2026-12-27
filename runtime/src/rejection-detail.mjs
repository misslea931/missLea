import {fields,operations} from './tool-catalog.mjs';

// Keep only schema vocabulary. Never retain arbitrary keys, values or paths.
const codes=new Set(('invalid_action_shape unknown_tool github_rest_path use_action_id use_input_id use_memory_id unknown_field required invalid_value invalid_type fresh_requires_read gmail_message_id attachment_or_part gmail_arguments drive_api_operation drive_multipart_arguments runtime_intervals subscription_arguments read_payload handle_or_text profile_origin_or_handle event_arguments work_arguments tool_arguments').split(' '));

// Revalidate the flattened event independently at the storage boundary.
export function safeRejectionDetail(data={}){
 const {issueCode,rejectedTool,rejectedOperation,rejectedIndex,rejectedField}=data;
 if(!codes.has(issueCode))return {};
 const result={issueCode};
 if(typeof rejectedTool!=='string'||!Object.hasOwn(fields,rejectedTool))return result;
 result.rejectedTool=rejectedTool;
 if(Object.hasOwn(operations,rejectedTool)&&operations[rejectedTool].split(' ').includes(rejectedOperation))result.rejectedOperation=rejectedOperation;
 if(Number.isSafeInteger(rejectedIndex)&&rejectedIndex>=0&&rejectedIndex<=999999)result.rejectedIndex=rejectedIndex;
 if(rejectedField&&fields[rejectedTool].split(' ').includes(rejectedField))result.rejectedField=rejectedField;
 return result;
}

export function rejectionDetail({issue,tool,operation}={}){
 const path=issue?.path;
 const match=typeof path==='string'&&path.length<=100?/^(?:actions\[(\d{1,6})\](?:\.|$))?(?:arguments\.)?([A-Za-z_][A-Za-z_0-9]*)?$/.exec(path):null;
 return safeRejectionDetail({issueCode:issue?.code,rejectedTool:tool,rejectedOperation:operation,
   rejectedIndex:match?.[1]===undefined?undefined:Number(match[1]),rejectedField:match?.[2]});
}
