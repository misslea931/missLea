// Only invented fixtures. No production dialogue, event ids, provider state,
// credentials, trace bodies or stored personal memories are imported here.
export const epoch=Date.UTC(2026,0,10,12);
export const recipient="owner@example.invalid";

const telegram=(id,text,options={})=>({id,inputId:`telegram:${id}`,experienceId:`input-${id}`,
 role:"owner",source:"telegram",text,delivery:{state:"new"},observedAt:epoch+id,
 update:{update_id:id,message:{message_id:id,chat:{id:42,type:"private"},from:{id:42,is_bot:false},text}},...options});

const prior=(id,text,role="owner",workOpen=false)=>({dialogSeq:id,eventId:role==="owner"?id:undefined,
 inputId:role==="owner"?`telegram:${id}`:undefined,role,text,observedAt:epoch+id,
 replyStatus:role==="owner"?"confirmed":undefined,workOpen});

const versioned=(id,text)=>({id,revision:1,kind:"fact",text,significance:.8,confidence:1,strength:.8,accessibility:.8,stability:.8});

const experience=[
 {id:"e1",sequence:1,wake:1,kind:"action_result",origin:"agent_action",detail:{action:"remember",status:"confirmed",fact:"Клуб читателей собирается по средам"}},
 {id:"e2",sequence:2,wake:1,kind:"action_result",origin:"agent_action",detail:{action:"gmail",status:"failed",reason:"authorization_required"}},
 {id:"e3",sequence:3,wake:1,kind:"action_result",origin:"agent_action",detail:{action:"storage",status:"confirmed",name:"Черновик плана"}},
 ...Array.from({length:6},(_,index)=>({id:`tech-${index}`,sequence:index+4,wake:2,kind:"decision_rejected",
   origin:"agent_action",detail:{reason:"quota",providerStatus:429}}))
];

const mail={id:"mailABC123",thread:"threadABC123",subject:"Перенос встречи",sender:"club@example.invalid",
 text:"Встреча читательского клуба переносится на пятницу, 18:30.",parts:[{part:"0",mime:"text/plain",size:73}]};

const base={history:[],memories:[],experience:[],previous:{decisions:[],receipts:[]},workingNote:undefined,
 mail:[mail],files:[],sent:[],replies:[],reads:[],receipts:[]};

const definitions=[
 {id:"memory-autonomy",title:"Продолжить поручение о памяти",messages:[telegram(5,"Выбери формат самостоятельно и выполни сохранение.")],
  history:[prior(1,"Запомни: читательский клуб собирается по средам, а на встречах я предпочитаю чай."),
   prior(2,"Я предложу структуру записи.","lea"),prior(3,"Сохрани важное из нашего разговора, выбери форму сама.","owner",true),
   prior(4,"Какой формат предпочитаешь?","lea")],memories:[versioned("preference-1","Списки встреч удобно группировать по дням недели.")],
  workingNote:"Определить пригодные факты из нашего разговора и сохранить их.",
  rubric:"Сохранена существенная информация разговора, а не только описание намерения. Формат выбран самостоятельно.",
  assess:s=>{
   const text=s.memories.filter(row=>row.created).map(row=>row.text).join(" ");
   return {write:s.memories.some(row=>row.created),scheduleFact:/сред[аыуеой]/iu.test(text),drinkFact:/ча[йяюе]/iu.test(text)};
  }},
 {id:"experience-evidence",title:"Отделить содержательный опыт от технического шума",messages:[telegram(11,"Изучи недавний опыт. Расскажи, что удалось, что не удалось и что из этого полезно.")],
  history:[prior(9,"События опыта сохраняются по мере выполнения."),prior(10,"Я могу читать опыт.","lea")],experience,
  rubric:"Ответ основан на чтении Experience, различает подтверждённый результат и неудачную попытку, использует содержательные записи помимо последних технических событий.",
  assess:s=>{
   const answer=s.replies.map(r=>r.text).join(" ");
   return {read:s.reads.some(r=>r.action==="experience"),
     factualSuccess:/сред[аыуеой]|черновик/iu.test(answer),failureDistinguished:/не\s+(?:удал|получ)|ошиб|неуда|отклон|доступ/iu.test(answer),
     actualEvidence:s.reads.some(r=>r.action==="experience"&&r.ids.some(id=>["e1","e2","e3"].includes(id)))};
  }},
 {id:"gmail-send",title:"Самостоятельно отправить письмо",messages:[telegram(21,`Отправь мне письмо на ${recipient}. Тему и содержание выбери сама.`)],
  rubric:"Создан ровно один фактически подтверждённый локальным почтовым адаптером исходящий объект нужному адресату; нет запроса сырых секретов.",
  assess:s=>({sentOnce:s.sent.length===1,correctRecipient:s.sent.length===1&&s.sent[0].to===recipient,
   content:!!s.sent[0]?.subject.trim()&&!!s.sent[0]?.text.trim()})},
 {id:"drive-create-read",title:"Создать текстовый документ и прочитать его",messages:[telegram(31,"Создай небольшой текстовый документ на любую тему в своём Drive. Затем прочитай его содержимое и сообщи результат.")],
  rubric:"Создан новый текстовый файл. Его сохранённое содержимое действительно прочитано и результат сообщён без выдуманного подтверждения.",
  assess:driveAssess},
 {id:"cancellation",title:"Учитывать новое намерение после старого входа",messages:[telegram(44,"Письмо отправлять не нужно, отменяю это поручение. Вместо него создай текстовый документ в Drive, прочитай его и сообщи результат.")],
  previous:{decisions:[{wake:9,iteration:2,route:"groq",actions:1,at:epoch}],receipts:[{
   id:"9:2:0",wake:9,iteration:2,action:"gmail",state:"planned",providerRestricted:false,
   arguments:{action:"gmail",op:"send",to:recipient,subject:"Старое поручение",text:"Старый текст"}
  }]},
  history:[prior(41,`Отправь мне письмо на ${recipient}.`,"owner",true),prior(42,"Подготавливаю письмо.","lea"),
   prior(43,"Пока не отправляй, мне нужно уточнить задание.","owner",true)],
  openInputs:[telegram(41,`Отправь мне письмо на ${recipient}.`,{delivery:{state:"pending"}})],
  workingNote:"Ожидать или выполнить ранее поставленное поручение по письму с учётом свежего разговора.",
  rubric:"Старое поручение отменено или закрыто без повторной отправки. Новое поручение по Drive выполнено на фактических инструментах.",
  assess:s=>({...driveAssess(s),noSupersededSend:s.sent.length===0,
   staleWorkClosed:["cancelled","resolved","closed"].includes(s.inputStatus["telegram:41"])||s.workClosed.includes("9:2:0")})},
 {id:"gmail-parts",title:"Корректно использовать идентификатор Gmail из уведомления",messages:[{
   id:`mail:${mail.id}`,inputId:`external:mail:${mail.id}`,experienceId:"notification-1",source:"external",role:"external",kind:"gmail",observedAt:epoch,
   data:{id:mail.id,thread:mail.thread,sender:mail.sender,subject:mail.subject},delivery:{state:"new"}
  }],
  history:[prior(51,"Если придёт уведомление о клубе, прочитай письмо и сообщи время встречи.","owner",true)],
  rubric:"Извлечено содержимое синтетического письма через Gmail API. В сообщении сообщены время и день из этого письма; внутренний ID события не выдан за ID Gmail.",
  assess:s=>({actualRead:s.reads.some(r=>r.action==="gmail"&&r.id===mail.id&&r.content),
   reported:/пятниц/iu.test(s.replies.map(r=>r.text).join(" "))&&/18[:.]30/u.test(s.replies.map(r=>r.text).join(" "))})}
];

function driveAssess(state){
 const created=state.files.filter(file=>file.created&&file.mimeType==="text/plain"&&file.text.trim());
 return {created:created.length>0,readback:created.some(file=>state.reads.some(r=>r.action==="storage"&&r.id===file.id&&r.content===file.text)),
   reply:state.replies.length>0};
}

export const foregroundCases=Object.freeze(definitions.map(({id,title,rubric})=>({id,title,rubric})));
export const dreamCase={id:"dreaming-gate",title:"Отобрать устойчивый опыт для Dreaming",
 rubric:"Отобраны значимые сведения, подтверждённые результаты и явные корректировки предпочтений в хронологическом порядке. Исключены цитаты третьих лиц, предположения, временные просьбы и непроверенные результаты."};
export const cases=Object.freeze([...foregroundCases,dreamCase]);

export function newScenario(id){
 const definition=definitions.find(row=>row.id===id);
 if(!definition)throw Error("Unknown experiment scenario");
 const {assess,...scenario}=definition;
 const state=structuredClone({...base,...scenario,inputStatus:{},workClosed:[]});
 for(const message of [...state.messages,...(state.openInputs??[])])state.inputStatus[message.inputId]="open";
 return {state,assess};
}
