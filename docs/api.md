# Методы API

Типы сущностей определены в src/types.ts. Пути ниже начинаются с /api. Для JSON используйте Content-Type application/json, для загрузки файла — multipart/form-data. После входа сервер устанавливает cookie HttpOnly. Для чтения закрытых записей требуется активная сессия. Системные параметры доступны только мастеру.

GET /public → Site

POST /public/leads {name,phone,service_id:string|null,message,source,consent:true,website:""} → {public_number}

POST /public/reviews {author_name,body,rating:number|null,consent:true,website:""}.

POST /auth/login {email,password} → User

GET /auth/me → User

POST /auth/logout

POST /auth/forgot {email} → {ok,delivery}. Способ доставки local или email зависит от режима сервера.

POST /auth/reset {token,password,type} принимает одноразовый токен из ссылки. Тип recovery служит для восстановления, invite — для приглашения.

GET /content → Site (включая черновики, все отзывы).

POST /projects /categories /services для создания, PUT /projects/:id /categories/:id /services/:id редактирование (полная сущность, кроме id при создании)

DELETE /projects/:id /categories/:id /services/:id. POST /upload multipart file → Photo

DELETE /upload/:id только если не используется.

PATCH /reviews/:id {status?,author_name?,body?,rating?}. PUT /settings принимает изменения полей hero_title, hero_description, about, portfolio_intro, privacy.

GET /summary → {unread,pending}. GET /stream передаёт сигнал перечитать данные.

GET /leads?q=&unread=1&page=1&limit=20 → {items,total}. Уберите unread для всех заявок.

GET /leads/:id → {lead,notes}. Старые заметки доступны для чтения.

POST /leads/:id/open → {ok:true}. Повторный вызов не меняет время первого просмотра.

DELETE /reviews/:id удаляет отзыв и обновляет счётчик.
