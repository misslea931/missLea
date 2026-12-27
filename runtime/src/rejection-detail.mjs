import {fields,operations} from './tool-catalog.mjs';

// Keep only schema vocabulary. Never retain arbitrary keys, values or paths.
const codes=new Set(('invalid_action_shape unknown_tool github_rest_path use_action_id use_input_id use_memory_id unknown_field required invalid_value invalid_type fresh_requires_read gmail_message_id attachment_or_part gmail_arguments drive_api_operation drive_multipart_arguments runtime_intervals subscription_arguments read_payload handle_or_text profile_origin_or_handle event_arguments work_arguments tool_arguments').split(' '));
export function rejectionDetail({issue,tool,operation}={}){
 if(!codes.has(issue?.code))return {};
 const result={issueCode:issue.code};
 if(typeof tool!=='string'||!Object.hasOwn(fields,tool))return result;
 result.rejectedTool=tool;
 if(Object.hasOwn(operations,tool)&&operations[tool].split(' ').includes(operation))result.rejectedOperation=operation;
 if(typeof issue.path!=='string'||issue.path.length>100)return result;
 const match=/^(?:actions\[(\d{1,6})\](?:\.|$))?(?:arguments\.)?([A-Za-z_][A-Za-z_0-9]*)?$/.exec(issue.path);
 if(!match)return result;
 if(match[1]!==undefined)result.rejectedIndex=Number(match[1]);
 if(match[2]&&fields[tool].split(' ').includes(match[2]))result.rejectedField=match[2];
 return result;
}
