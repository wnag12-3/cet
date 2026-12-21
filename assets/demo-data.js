/* 由 tools/gen_templates.py 自动生成，请勿手动修改 */
window.DEMO_BANK = {
  "schemaVersion": 1,
  "meta": {
    "name": "内置示例题库（原创，非真题）",
    "author": "cet-free",
    "note": "用于演示题库格式与导入流程，可随时删除。"
  },
  "papers": [
    {
      "id": "demo-cet4-01",
      "level": "CET4",
      "year": 2026,
      "month": 6,
      "set": 1,
      "title": "示例卷 · 四级全题型演示（原创）",
      "durationMinutes": 125,
      "source": "原创示例，仅演示题库格式，非真题",
      "passages": {
        "L1": {
          "title": "News Report 1",
          "transcript": "Students at a university in Canada who walk to campus for at least fifteen minutes each morning concentrate better in their first class, according to a new study. Researchers followed more than eight hundred volunteers over one semester and asked them to record their travel habits and mood. Those who walked regularly not only paid more attention in morning lectures, but were also more likely to keep exercising in the evening."
        },
        "L2": {
          "title": "Conversation 1",
          "transcript": "M: Hi Linda, are you still looking for a part-time job this term?\nW: Yes, but I have only ten hours a week, so I can't work in a cafe or a restaurant.\nM: The library is hiring assistants to put books back on the shelves. The shifts are short and quite flexible.\nW: That sounds perfect. Do I need to hand in a paper application form?\nM: No, just fill in the form on the library website and the manager will call you within a week.\nW: Great. I'll do it tonight."
        },
        "L3": {
          "title": "Passage 1",
          "transcript": "City farms are becoming popular in many large cities. On small pieces of unused land, volunteers grow vegetables and flowers without chemicals. These farms do more than provide fresh food: they also give people who live alone a chance to meet their neighbours. Local schools often visit them, and some farms run weekend classes where children learn where their food comes from. Supporters say the farms turn empty lots into lively community centres."
        },
        "CL1": {
          "title": "选词填空（缩略示例：4 空 / 7 词）",
          "text": "Learning a new language as an adult can feel [26] at first. However, research suggests that the brain remains [27] throughout life. The key is regular practice: short daily sessions are usually more [28] than one long weekly lesson, because they help the learner review new words before they are forgotten. In addition, even [29] conversations with native speakers can build confidence faster than studying alone."
        },
        "M1": {
          "title": "段落匹配（缩略示例：4 段 / 2 题）",
          "text": "A) Ten years ago, the town library in Riverton lent only books. Today it also lends tools, cameras and even musical instruments.\n\nB) The change began when the head librarian noticed that many young families could not afford a bicycle for a few weeks. She added a small rack of second-hand bikes.\n\nC) Local shop owners were at first doubtful, but they soon found that people who borrowed a tool often came back to buy materials for their repairs.\n\nD) The library now runs evening classes as well, teaching residents how to use the tools safely and how to fix small household items."
        },
        "R1": {
          "title": "Passage One（仔细阅读）",
          "text": "Night trains are returning to Europe. For years, budget airlines made short flights so cheap that sleeping on a train seemed old-fashioned. But rising concern about climate change has changed the way many travellers think. A train journey from Paris to Berlin produces far less carbon dioxide per passenger than the same trip by plane. Rail companies have responded by ordering new sleeping cars with quiet cabins and reliable Wi-Fi. Travellers, in turn, are discovering that a night train saves the cost of a hotel: they go to sleep in one city and wake up in another, ready for the day. The comeback is not without problems, however, as tracks are crowded and tickets for popular routes sell out weeks in advance."
        }
      },
      "optionSets": {
        "bank1": [
          "awkward",
          "challenging",
          "effective",
          "flexible",
          "gradually",
          "beginners",
          "impossible"
        ]
      },
      "questions": [
        {
          "id": "w1",
          "type": "writing",
          "score": 15,
          "stem": "Directions: Suppose your university is collecting students' opinions on whether the library should stay open until midnight during the final exam week. Write a short essay to express your view. You should write at least 120 words but no more than 180 words.",
          "answer": "In my view, the library should certainly stay open until midnight during the final exam week. Final exams are concentrated in a single week, and many students find that they study most efficiently in a quiet, well-lit environment with books and online databases at hand. Keeping the library open later gives them the extra hours they badly need.\n\nOf course, some may worry about the cost and the safety of students returning to their dormitories late at night. These concerns can be addressed by limiting the extended opening to the exam week, arranging campus shuttle buses, and having staff on duty. A temporary, well-managed extension is a small price to pay for students' success.",
          "explanation": "写作思路（15 分制）：观点明确（支持延长开放）→ 理由（备考需要安静环境、时间集中）→ 让步并给措施（成本与安全：限定期限、班车、值班）→ 收束。\n可用句型：In my view, ... / Of course, some may worry about ... / These concerns can be addressed by ..."
        },
        {
          "id": "l1-1",
          "number": 1,
          "type": "listening_news",
          "score": 7.1,
          "passageId": "L1",
          "stem": "What did the new study find about students who walk to campus in the morning?",
          "options": [
            "They arrive at school earlier than others.",
            "They concentrate better in their first class.",
            "They spend more time on homework.",
            "They sleep longer at night."
          ],
          "answer": "B",
          "explanation": "新闻开头提到 who walk to campus ... concentrate better in their first class，B 为原文同义复述。A、C、D 均未提及。"
        },
        {
          "id": "l1-2",
          "number": 2,
          "type": "listening_news",
          "score": 7.1,
          "passageId": "L1",
          "stem": "What were the walkers more likely to do according to the researchers?",
          "options": [
            "Keep exercising in the evening.",
            "Join more campus clubs.",
            "Study abroad for a year.",
            "Change their morning classes."
          ],
          "answer": "A",
          "explanation": "末尾 were also more likely to keep exercising in the evening，A 直接对应。"
        },
        {
          "id": "l2-3",
          "number": 3,
          "type": "listening_conversation",
          "score": 7.1,
          "passageId": "L2",
          "stem": "Why can't the woman work in a cafe or a restaurant?",
          "options": [
            "She has no work experience.",
            "She can only work ten hours a week.",
            "The pay is too low for her.",
            "She dislikes working at weekends."
          ],
          "answer": "B",
          "explanation": "女士说 I have only ten hours a week, so I can't work in a cafe or a restaurant，B 为原因原词。"
        },
        {
          "id": "l2-4",
          "number": 4,
          "type": "listening_conversation",
          "score": 7.1,
          "passageId": "L2",
          "stem": "What does the man tell the woman to do to apply for the library job?",
          "options": [
            "Hand in a paper form to the manager.",
            "Call the library manager directly.",
            "Fill in an online form on the library website.",
            "Ask a teacher for a recommendation."
          ],
          "answer": "C",
          "explanation": "男士说 just fill in the form on the library website，C 为同义转述；A 被 No 否定。"
        },
        {
          "id": "l3-5",
          "number": 5,
          "type": "listening_passage",
          "score": 7.1,
          "passageId": "L3",
          "stem": "What does the passage say about the vegetables grown on city farms?",
          "options": [
            "They are sold at high prices.",
            "They are grown without chemicals.",
            "They are mainly for school lunches.",
            "They are imported from nearby farms."
          ],
          "answer": "B",
          "explanation": "原文 volunteers grow vegetables and flowers without chemicals，B 为原词对应。"
        },
        {
          "id": "l3-6",
          "number": 6,
          "type": "listening_passage",
          "score": 7.1,
          "passageId": "L3",
          "stem": "Who does the speaker say benefit from the chance to meet neighbours?",
          "options": [
            "People who live alone.",
            "Children at local schools.",
            "Volunteers who run the farms.",
            "Farmers from nearby areas."
          ],
          "answer": "A",
          "explanation": "原文 give people who live alone a chance to meet their neighbours，A 直接对应。"
        },
        {
          "id": "cl-26",
          "number": 26,
          "type": "reading_cloze",
          "score": 3.55,
          "passageId": "CL1",
          "optionSet": "bank1",
          "stem": "",
          "answer": "B",
          "explanation": "空格在 feel 之后需要形容词；成人学新语言起初会觉得「有挑战性」，challenging 最符合语境。gradually 是副词、beginners 是名词，不能填入。"
        },
        {
          "id": "cl-27",
          "number": 27,
          "type": "reading_cloze",
          "score": 3.55,
          "passageId": "CL1",
          "optionSet": "bank1",
          "stem": "",
          "answer": "D",
          "explanation": "remains 后接形容词作表语；flexible 表示「有弹性的、可塑的」，与 however 的转折呼应。"
        },
        {
          "id": "cl-28",
          "number": 28,
          "type": "reading_cloze",
          "score": 3.55,
          "passageId": "CL1",
          "optionSet": "bank1",
          "stem": "",
          "answer": "C",
          "explanation": "more ... than 结构需要形容词；effective 与 one long weekly lesson 形成对比，表示「更有效」。"
        },
        {
          "id": "cl-29",
          "number": 29,
          "type": "reading_cloze",
          "score": 3.55,
          "passageId": "CL1",
          "optionSet": "bank1",
          "stem": "",
          "answer": "A",
          "explanation": "even 修饰形容词；awkward conversations 表示「哪怕是不太自在的对话」，与后文 build confidence 呼应。"
        },
        {
          "id": "m-30",
          "number": 30,
          "type": "reading_matching",
          "score": 7.1,
          "passageId": "M1",
          "stem": "The library started lending bicycles because some young families could not afford one.",
          "answer": "B",
          "explanation": "B 段提到 head librarian noticed that many young families could not afford a bicycle，于是增加了二手车架。"
        },
        {
          "id": "m-31",
          "number": 31,
          "type": "reading_matching",
          "score": 7.1,
          "passageId": "M1",
          "stem": "Shop owners found that people who borrowed tools later bought supplies from them.",
          "answer": "C",
          "explanation": "C 段说 people who borrowed a tool often came back to buy materials for their repairs，与题干同义。"
        },
        {
          "id": "r-32",
          "number": 32,
          "type": "reading_careful",
          "score": 14.2,
          "passageId": "R1",
          "stem": "Why did night trains become unpopular for years?",
          "options": [
            "They were slower than ships.",
            "Budget airlines offered very cheap short flights.",
            "Rail companies closed all sleeping cars.",
            "Governments taxed train tickets heavily."
          ],
          "answer": "B",
          "explanation": "第二句 budget airlines made short flights so cheap that sleeping on a train seemed old-fashioned，B 为原因。"
        },
        {
          "id": "r-33",
          "number": 33,
          "type": "reading_careful",
          "score": 14.2,
          "passageId": "R1",
          "stem": "What advantage of night trains does the passage mention for travellers?",
          "options": [
            "They are always cheaper than any other transport.",
            "They save the cost of a hotel during the journey.",
            "They offer free meals in quiet cabins.",
            "They never sell out on popular routes."
          ],
          "answer": "B",
          "explanation": "原文 a night train saves the cost of a hotel，B 直接对应；D 与末句 tickets ... sell out weeks in advance 相反。"
        },
        {
          "id": "t1",
          "type": "translation",
          "score": 15,
          "stem": "近年来，中国许多城市利用街角的小块空地建起了“口袋公园”。这些公园面积不大，却为附近居民提供了散步、休息和与邻居交谈的场所。专家认为，口袋公园不仅改善了城市环境，也让社区生活更有活力。",
          "answer": "In recent years, many cities in China have built \"pocket parks\" on small pieces of unused land at street corners. Although these parks are small, they offer nearby residents places to take a walk, rest and talk with their neighbours. Experts believe that pocket parks not only improve the urban environment but also make community life more lively.",
          "explanation": "要点：利用…建起 → build ... on / using ...；为…提供…场所 → offer / provide ... places to ...；不仅…也… → not only ... but also ...；更有活力 → more lively。"
        }
      ]
    },
    {
      "id": "demo-cet6-01",
      "level": "CET6",
      "year": 2026,
      "month": 6,
      "set": 1,
      "title": "示例卷 · 六级精简演示（原创）",
      "durationMinutes": 125,
      "source": "原创示例，仅演示题库格式，非真题",
      "passages": {
        "L1": {
          "title": "Lecture 1",
          "transcript": "Today I want to talk about why we forget things we have studied. Psychologists call this the forgetting curve. When you first learn some new information, you remember almost all of it. Within a few days, however, a large part disappears unless you review it. The good news is that each time you recall something, the curve becomes flatter, so reviewing at increasing intervals, after one day, then three days, then a week, is far more efficient than studying the same material over and over in a single evening."
        },
        "R1": {
          "title": "Passage One（仔细阅读）",
          "text": "When a company announces that it will let employees work from home several days a week, critics often predict a drop in creativity. A recent survey of two hundred design firms tells a different story. Teams that met in person only once a month reported more original ideas than teams required to share an office every day, possibly because they had longer periods of uninterrupted time. Yet the same survey found that new employees learned the job considerably more slowly when they rarely saw experienced colleagues. The lesson, the authors argue, is not to choose between office and home, but to match the arrangement to the kind of work and the people doing it."
        }
      },
      "optionSets": {},
      "questions": [
        {
          "id": "w1",
          "type": "writing",
          "score": 15,
          "stem": "Directions: For this part, you are allowed 30 minutes to write an essay on the importance of lifelong learning. You should write at least 150 words but no more than 200 words.",
          "answer": "In an age when technology reshapes entire industries within a few years, lifelong learning is no longer optional; it is the foundation of a successful and fulfilling life.\n\nGraduates who stop learning after university may soon find their skills out of date. By contrast, those who keep acquiring new knowledge — whether a foreign language, a programming tool or a simple skill such as public speaking — adapt more easily to change and enjoy greater confidence at work. Lifelong learning also keeps the mind active and enriches personal life, enabling people to understand the world and themselves more deeply.\n\nSchools and employers can help by providing flexible courses and time for study, but the decision ultimately lies with each individual. Learning is a journey without a finishing line, and those who embrace it will be better prepared for whatever the future holds.",
          "explanation": "写作思路（15 分制）：点明观点（终身学习是成功与充实生活的基础）→ 对比论证（停止学习 vs 持续学习）→ 拓展（保持思维活跃、丰富生活）→ 建议与收束。"
        },
        {
          "id": "l1-1",
          "number": 1,
          "type": "listening_lecture",
          "score": 7.1,
          "passageId": "L1",
          "stem": "What happens to newly learned information within a few days without review?",
          "options": [
            "It stays complete in memory for months.",
            "Much of it disappears.",
            "It becomes more accurate over time.",
            "It moves into short-term memory."
          ],
          "answer": "B",
          "explanation": "原文 Within a few days, however, a large part disappears unless you review it，B 为同义转述。"
        },
        {
          "id": "r-2",
          "number": 2,
          "type": "reading_careful",
          "score": 14.2,
          "passageId": "R1",
          "stem": "What did the survey of design firms find about teams that met in person only once a month?",
          "options": [
            "They produced fewer original ideas.",
            "They had more original ideas than teams sharing an office daily.",
            "They spent more hours in meetings.",
            "They were less satisfied with their managers."
          ],
          "answer": "B",
          "explanation": "第三句 Teams that met in person only once a month reported more original ideas than teams required to share an office every day，B 直接对应；A 与原文相反。"
        },
        {
          "id": "t-3",
          "number": 3,
          "type": "translation",
          "score": 15,
          "stem": "二十四节气是中国古代农耕文明的产物。古人通过观察太阳在一年中的位置变化，把一年分为二十四个节气，用来指导农业生产。如今，二十四节气不仅仍然影响着人们的生活，还被列入联合国教科文组织人类非物质文化遗产名录。",
          "answer": "The twenty-four solar terms are a product of China's ancient farming civilization. By observing changes in the sun's position throughout the year, ancient Chinese divided a year into twenty-four solar terms to guide agricultural production. Today, the twenty-four solar terms not only still influence people's daily lives, but have also been included on UNESCO's Representative List of the Intangible Cultural Heritage of Humanity.",
          "explanation": "要点：农耕文明的产物 → a product of the farming civilization；通过观察 → by observing；把…分为 → divide ... into ...；被列入…名录 → be included on the ... List。"
        }
      ]
    }
  ]
};
window.CSV_TEMPLATE = "试卷ID,级别,年份,月份,套数,试卷标题,考试时长(分钟),题号,题型,分值,题干,选项A,选项B,选项C,选项D,选项E,选项F,选项G,选项H,答案,解析,材料ID,材料标题,材料正文,听力音频,听力原文,材料译文,词库ID,词库\r\nmy-cet4-01,四级,2026,12,1,我用 Excel 录入的四级试卷（模板示例）,125,,写作,15,\"Directions: Suppose your university is planning to set up a \"\"study buddy\"\" program that pairs new students with seniors. Write a short essay to express your view. You should write at least 120 words but no more than 180 words.\",,,,,,,,,\"In my view, a study buddy program is a simple idea with real benefits.\n\nFor new students, university life can be confusing: they must choose courses, manage their time and adapt to a very different way of learning. A senior who has already walked the same path can offer practical advice that no handbook can provide. For the seniors themselves, acting as a buddy helps them review what they have learned and develop patience and communication skills.\n\nTo make the program work, the pairing should be based on majors and interests, and each buddy should meet at least once a week. With clear rules and support from the university, such a program can help every student feel at home.\",写作思路：观点（有意义）→ 对新生的好处（选课、时间管理、适应学习方式）→ 对学长学姐的好处（复盘、耐心与沟通）→ 如何落地（按专业兴趣配对、每周见面）。,,,,,,,,\r\nmy-cet4-01,四级,2026,12,1,我用 Excel 录入的四级试卷（模板示例）,125,1,短篇新闻,7.1,What is the news report mainly about?,A new library on a university campus.,A study on how morning walking affects students.,A rise in the price of campus meals.,A plan to build more student dormitories.,,,,,B,新闻开头即点题：一项新研究发现晨间步行上学的学生第一节课注意力更集中，B 概括最全面。,news1,News Report 1,,audio/my-cet4-01/news1.mp3,A new study at a Canadian university suggests that students who walk to campus for at least fifteen minutes each morning concentrate better in their first class. Researchers followed more than eight hundred volunteers over one semester.,,,\r\nmy-cet4-01,四级,2026,12,1,我用 Excel 录入的四级试卷（模板示例）,125,2,短篇新闻,7.1,How many volunteers took part in the study?,About 150.,About 400.,More than 800.,\"More than 1,500.\",,,,,C,原文 more than eight hundred volunteers，C 为原词对应。,news1,News Report 1,,audio/my-cet4-01/news1.mp3,A new study at a Canadian university suggests that students who walk to campus for at least fifteen minutes each morning concentrate better in their first class. Researchers followed more than eight hundred volunteers over one semester.,,,\r\nmy-cet4-01,四级,2026,12,1,我用 Excel 录入的四级试卷（模板示例）,125,,翻译,15,近年来，越来越多的年轻人选择在周末走进博物馆。他们不仅希望了解历史，也把博物馆当作放松和社交的好去处。为了吸引年轻人，许多博物馆延长了开放时间，并推出了夜场活动。,,,,,,,,,\"In recent years, more and more young people have chosen to visit museums at weekends. They hope not only to learn about history, but also to treat museums as good places to relax and socialize. To attract young visitors, many museums have extended their opening hours and introduced evening events.\",要点：越来越多的 → more and more / an increasing number of；不仅…也… → not only ... but also ...；把…当作 → treat ... as ...；延长开放时间 → extend opening hours；夜场活动 → evening events。,,,,,,,,\r\n";
